import {
  getRegistrationAvailability,
  isRaceEditionPast,
  isUnderfilledRaceRosterCorrectionOpen,
  type SeasonRaceCalendar,
} from "@/lib/game/race-calendar";
import { getRaceRegistrationHref } from "@/lib/game/race-navigation";
import { STAFF_RECRUITMENT_ALERTS_HREF } from "@/lib/game/staff-market-navigation";
import { FAN_CLUB_PRODUCTS } from "@/lib/game/fan-club-pilot";
import { RIDER_RATING_AXES, type RiderRatingKey } from "@/lib/game/rider-profile";
import type { OverweightRiderSummary } from "./rider-weight-status";
import { getWeightProgramCooldownDays } from "./weight-program";
import {
  getDashboardConstructionOpportunity,
  type DashboardConstructionContext,
} from "@/lib/game/dashboard-construction-alert";
import {
  INFRASTRUCTURE_SPECIALIZATION_UNLOCK_LEVEL,
  TEAM_INFRASTRUCTURE_SPECIALIZATION_PROPOSALS,
} from "@/lib/game/infrastructure-specializations";
import type { DashboardFederationConstructionOpportunity } from "@/services/dashboard-federation-construction";
import { getFinancialMoralePenalty } from "@/lib/game/financial-morale";
import { FEDERATION_CALLUP_AUTO_CONFIRM_SEASON } from "@/lib/game/federation-callups";
import { getRosterArbitrationTitle, ROSTER_ARBITRATION_HREF } from "@/lib/game/roster-arbitration";

export const DASHBOARD_ASSISTANT_ENABLED = true;

export type DashboardJournalItem = {
  id: string;
  type: string;
  title: string;
  detail: string;
  href: string;
  important: boolean;
  sentAt: string;
  read: boolean;
};

export type NewcomerJourneyStepKey =
  | "claim_daily_reward"
  | "post_global_chat_message"
  | "configure_training"
  | "recruit_staff_member"
  | "place_auction_bid"
  | "register_for_race"
  | "prepare_race"
  | "follow_race_live";

export type NewcomerJourneyStep = {
  key: NewcomerJourneyStepKey;
  position: number;
  title: string;
  description: string;
  href: string;
  rewardCash: number;
  rewardExperience: number;
  completed: boolean;
  claimed: boolean;
};

export type NewcomerJourney = {
  enrolledAt: string;
  chapter: string;
  wave: number;
  totalWaves: number;
  completedCount: number;
  claimedCount: number;
  totalCount: number;
  steps: NewcomerJourneyStep[];
};

export type DashboardAssistantSnapshot = {
  formCampReport?: DashboardFormCampReportSummary | null;
  federationVoteReminder?: DashboardFederationVoteReminder | null;
  nationalChampionshipRouteReminder?: DashboardNationalChampionshipRouteReminder | null;
  federationConstructionOpportunity?: DashboardFederationConstructionOpportunity | null;
  staffAcademyOpportunity?: { freeSlotCount: number; eligibleMemberCount: number } | null;
  staffNaturalizationOpportunity?: {
    eligibleMemberCount: number;
    remainingCount: number;
    targetCountryName: string;
  } | null;
  halloweenShopEndsAt?: string | null;
  naturalizationAlerts?: DashboardNaturalizationAlert[];
  emptyRosterRecoveryAvailable?: boolean;
  currentRosterOverflowCount?: number;
  gameDate: string;
  minimumForm: number;
  untreatedInjuryCount: number;
  lowFormCount: number;
  overweightRiders?: OverweightRiderSummary[];
  completedScoutingCount: number;
  availableScoutCount: number;
  availableRndEngineerCount: number;
  availablePhysiotherapistSlotCount: number;
  ridersWithoutPhysiotherapistCount: number;
  zeroTrainingCount: number;
  trainingCapAlerts?: DashboardTrainingCapAlert[];
  seniorSessionCount: number;
  seniorCompletedCount: number;
  seniorSkippedCount: number;
  seniorProgressCount: number;
  juniorRiderCount: number;
  juniorTrainedRiderCount: number;
  juniorProgressCount: number;
  juniorManualTrainingDueCount: number;
  juniorManualTrainingSlot: "manual_am" | "manual_pm" | null;
  auctionCount: number;
  dailyAuctionCount: number;
  directorAuctionCount: number;
  nextAuctionCloseAt: string | null;
  pendingSelectionCount: number;
  federationSelectionReminderCount: number;
  federationSelectionReminderNextLabel: string | null;
  federationSelectionReminderNextClosesAt: string | null;
  federationSelectionReminderCountryCode: string | null;
  pendingDirectOfferCount: number;
  contractRenewalCount: number;
  youthAlertCount: number;
  nextSeasonRosterProjectedCount: number;
  nextSeasonRosterOverflowCount: number;
  watchedAuctionClosingCount: number;
  staffMarketCount: number;
  preparationReminderCount: number;
  riderRecruitmentMatchCount: number;
  staffRecruitmentMatchCount: number;
  sponsorSignatureAvailable: boolean;
  sponsorRenewalAvailable: boolean;
  sponsorJerseyChangeAvailable: boolean;
  sponsorTargetSeasonName: string | null;
  secondarySponsorSignatureAvailable?: boolean;
  secondarySponsorTargetSeasonName?: string | null;
  equipmentPartnerSignatureAvailable: boolean;
  federationEquipmentSelectionRequired: boolean;
  federationEquipmentCountryCode: string | null;
  developmentTeamSetupRequired: boolean;
  developmentTeamSetupCurrentDayNumber: number;
  developmentRaceRegistrationReminderCount: number;
  developmentRaceRegistrationReminderNextName: string | null;
  developmentRaceRegistrationReminderNextEditionId: string | null;
  constructionContext: DashboardConstructionContext | null;
  pendingInfrastructureOrientations: DashboardInfrastructureOrientation[];
  fanClubShopLevel: number;
  fanClubStockCount: number;
  fanClubOutOfStockProductCodes?: readonly string[];
  fanClubSalesProcessedToday: boolean;
  fanClubTodayUnitsSold: number;
  fanClubTodayRevenue: number;
  welcomeJourney?: NewcomerJourney | null;
  journalItems: DashboardJournalItem[];
};

export type DashboardFormCampReportSummary = {
  dayNumber: number;
  riderCount: number;
  totalFormGain: number;
};

export type DashboardFederationVoteReminder = {
  countryCode: string;
  closesAt: string;
  phase: "applications" | "voting";
};

export type DashboardNationalChampionshipRouteReminder = {
  countryCode: string;
  closesAt: string;
  targetGameYear: number;
};

export type DashboardInfrastructureOrientation = {
  infrastructureCode: string;
  buildingName: string;
  level: number;
};

export type DashboardAssistantLine = {
  id: string;
  tone: "alert" | "info" | "success";
  metric: string;
  title: string;
  detail: string;
  href: string | null;
  keepVisible?: boolean;
  naturalizationTarget?: Pick<DashboardNaturalizationAlert, "subjectType" | "subjectId" | "targetCountryId">;
};

export type DashboardTrainingCapAlert = {
  riderId: string;
  riderName: string;
  stat: RiderRatingKey;
  cap: number;
};

export type DashboardNaturalizationAlert = {
  subjectType: "professional" | "youth";
  subjectId: string;
  targetCountryId: string;
  name: string;
  currentCountryName: string;
  targetCountryName: string;
  elapsedDays: number;
  requiredDays: number;
};

export type DashboardRaceRosterAlert = {
  id: string;
  raceName: string;
  title: string;
  detail: string;
  metric: string;
  href: string;
  dayNumber: number;
  prestigeRank: number;
};

export type DashboardRaceRegistrationAlert = {
  id: string;
  raceName: string;
  href: string;
  dayNumber: number;
  prestigeRank: number;
};

const ALERT_PRIORITY = [
  "current-roster-overflow",
  "empty-roster-recovery",
  "race-roster-alerts",
  "negative-cash",
  "federation-vote-reminder",
  "federation-candidacy-reminder",
  "national-championship-route-reminder",
  "halloween-shop-closing",
  "development-race-registration-reminder",
  "development-team-setup",
  "infrastructure-construction",
  "federation-infrastructure-construction",
  "infrastructure-orientation",
  "contract-renewals",
  "low-reputation-registrations",
  "untreated-injuries",
  "physiotherapist-assignments",
  "staff-academy-training",
  "staff-naturalization",
  "overweight-riders",
  "underweight-riders",
  "junior-manual-training",
  "federation-selection-reminder",
  "pending-selections",
  "pending-direct-offers",
  "sponsor-signature",
  "sponsor-renewal",
  "secondary-sponsor-signature",
  "sponsor-jersey-change",
  "equipment-partner-signature",
  "federation-equipment-selection",
  "rider-recruitment-matches",
  "staff-recruitment-matches",
  "completed-scouting",
  "available-scouts",
  "available-rnd-engineers",
  "low-form",
  "zero-training",
  "training-cap",
  "fan-club-out-of-stock",
  "next-season-roster-overflow",
  "youth-alerts",
  "naturalization",
] as const;

const FEDERATION_VOTE_DEADLINE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

export function buildDashboardAssistantLines({
  snapshot,
  gameYear = 0,
  raceRosterAlerts = [],
  raceRegistrationAlerts = [],
  rewardCount,
  cashBalance,
  isProfessionalTeam = false,
  now = new Date(),
}: {
  snapshot: DashboardAssistantSnapshot;
  gameYear?: number;
  raceRosterAlerts?: DashboardRaceRosterAlert[];
  raceRegistrationAlerts?: DashboardRaceRegistrationAlert[];
  rewardCount: number;
  cashBalance: number | null;
  isProfessionalTeam?: boolean;
  now?: Date;
}): { alerts: DashboardAssistantLine[]; information: DashboardAssistantLine[] } {
  const alerts: DashboardAssistantLine[] = [];

  const overflow = snapshot.currentRosterOverflowCount ?? 0;
  if (overflow > 0) {
    alerts.push({
      id: "current-roster-overflow",
      tone: "alert",
      metric: String(overflow),
      title: getRosterArbitrationTitle(overflow),
      detail: "Réduisez votre effectif pour débloquer les inscriptions aux courses. Les départs validés dans l’arbitrage sont sans indemnité.",
      href: ROSTER_ARBITRATION_HREF,
    });
  }

  if (snapshot.emptyRosterRecoveryAvailable === true) {
    alerts.push({
      id: "empty-roster-recovery",
      tone: "alert",
      metric: "7",
      title: "Votre effectif est vide",
      detail:
        "Relancez votre équipe avec 7 coureurs de base de sa nationalité depuis la rubrique Effectif.",
      href: "/jeu/effectif#relancer-effectif",
    });
  }

  const halloweenClosingTime = Date.parse(snapshot.halloweenShopEndsAt ?? "");
  const halloweenDaysLeft = Math.ceil((halloweenClosingTime - now.getTime()) / 86_400_000);
  if (Number.isFinite(halloweenDaysLeft) && halloweenDaysLeft > 0) {
    alerts.push({
      id: "halloween-shop-closing",
      tone: "alert",
      metric: `${halloweenDaysLeft} j`,
      title: halloweenDaysLeft === 1
        ? "Plus que 1 jour pour dépenser vos roues"
        : `Plus que ${halloweenDaysLeft} jours pour dépenser vos roues`,
      detail: "Ouvrez la boutique Halloween pour échanger vos roues contre des récompenses.",
      href: "/jeu/halloween?onglet=boutique",
    });
  }

  const staffNaturalization = snapshot.staffNaturalizationOpportunity;
  if (staffNaturalization && staffNaturalization.eligibleMemberCount > 0 && staffNaturalization.remainingCount > 0) {
    alerts.push({
      id: "staff-naturalization",
      tone: "info",
      metric: String(Math.min(staffNaturalization.eligibleMemberCount, staffNaturalization.remainingCount)),
      title: "Naturalisation du staff disponible",
      detail: staffNaturalization.remainingCount === 1
        ? `Vers ${staffNaturalization.targetCountryName} · 1 naturalisation disponible cette saison.`
        : `Vers ${staffNaturalization.targetCountryName} · ${staffNaturalization.remainingCount} naturalisations disponibles cette saison.`,
      href: "/jeu/staff?onglet=equipe",
    });
  }

  for (const target of snapshot.naturalizationAlerts ?? []) {
    alerts.push({
      id: `naturalization:${target.subjectType}:${target.subjectId}`,
      tone: "info",
      metric: target.subjectType === "professional" ? "Pro" : "Jr",
      title: `Naturalisation possible · ${target.name}`,
      detail: `${target.currentCountryName} → ${target.targetCountryName} · Ancienneté requise atteinte`,
      href: target.subjectType === "professional"
        ? `/jeu/coureurs/${target.subjectId}#naturalisation`
        : `/jeu/centre-de-formation?onglet=ecole#junior-${target.subjectId}`,
      naturalizationTarget: { subjectType: target.subjectType, subjectId: target.subjectId, targetCountryId: target.targetCountryId },
    });
  }

  if (snapshot.developmentTeamSetupRequired) {
    alerts.push({
      id: "development-team-setup",
      tone: "alert",
      metric: "J7",
      title: "Effectif DevTeam à composer",
      detail:
        snapshot.developmentTeamSetupCurrentDayNumber === 7
          ? "Dernier jour : enregistrez au moins un junior avant la fermeture ce soir."
          : `J${snapshot.developmentTeamSetupCurrentDayNumber} en cours · composition possible jusqu’à la fin de J7.`,
      href: "/jeu/centre-de-formation?onglet=development&dev=effectif",
    });
  }

  const construction = getDashboardConstructionOpportunity(
    snapshot.constructionContext,
  );
  if (construction) {
    const secondLine = construction.slotNumber === 2;
    alerts.push({
      id: "infrastructure-construction",
      tone: "alert",
      metric: `L${construction.slotNumber}`,
      title: secondLine
        ? "Second chantier possible"
        : "Bâtiment à construire",
      detail: secondLine
        ? `Le talent « Double chantier » ouvre une seconde ligne · ${construction.buildingName} peut être lancé.`
        : `La file de construction est libre · ${construction.buildingName} peut être lancé.`,
      href: construction.href,
    });
  }

  for (const orientation of snapshot.pendingInfrastructureOrientations) {
    alerts.push({
      id: `infrastructure-orientation:${orientation.infrastructureCode}`,
      tone: "alert",
      metric: `N${orientation.level}`,
      title: `${orientation.buildingName} · orientation à choisir`,
      detail:
        "Ce bâtiment a atteint le niveau 3 requis, mais sa voie de spécialisation n’a pas encore été sélectionnée.",
      href: `/jeu/infrastructures#batiment-${orientation.infrastructureCode}`,
    });
  }

  if (
    snapshot.developmentRaceRegistrationReminderCount > 0 &&
    snapshot.developmentRaceRegistrationReminderNextName &&
    snapshot.developmentRaceRegistrationReminderNextEditionId
  ) {
    const count = snapshot.developmentRaceRegistrationReminderCount;
    alerts.push({
      id: "development-race-registration-reminder",
      tone: "alert",
      metric: String(count),
      title: pluralize(
        count,
        "engagement DevTeam à préparer",
        "engagements DevTeam à préparer",
      ),
      detail: `Demain : ${snapshot.developmentRaceRegistrationReminderNextName} · aucun junior engagé${count > 1 ? ` (${count} courses à composer)` : ""}.`,
      href: `/jeu/centre-de-formation?onglet=development&dev=calendrier#dev-race-${snapshot.developmentRaceRegistrationReminderNextEditionId}`,
    });
  }

  if (snapshot.untreatedInjuryCount > 0) {
    alerts.push({
      id: "untreated-injuries",
      tone: "alert",
      metric: String(snapshot.untreatedInjuryCount),
      title: pluralize(snapshot.untreatedInjuryCount, "blessé sans soins", "blessés sans soins"),
      detail: "Un protocole médical reste à choisir.",
      href: "/jeu/centre-de-soin?onglet=blessures",
    });
  }

  if (
    snapshot.availablePhysiotherapistSlotCount > 0 &&
    snapshot.ridersWithoutPhysiotherapistCount > 0
  ) {
    const riderCount = snapshot.ridersWithoutPhysiotherapistCount;
    const slotCount = snapshot.availablePhysiotherapistSlotCount;
    alerts.push({
      id: "physiotherapist-assignments",
      tone: "alert",
      metric: String(riderCount),
      title: pluralize(riderCount, "coureur sans kiné", "coureurs sans kiné"),
      detail: `${slotCount} ${pluralize(slotCount, "place disponible", "places disponibles")} chez vos kinés. Affectez vos coureurs pour protéger leur forme.`,
      href: "/jeu/centre-de-soin?onglet=kines&filtre=sans-kine",
      keepVisible: true,
    });
  }

  const staffAcademy = snapshot.staffAcademyOpportunity;
  if (staffAcademy && staffAcademy.freeSlotCount > 0 && staffAcademy.eligibleMemberCount > 0) {
    const { freeSlotCount, eligibleMemberCount } = staffAcademy;
    alerts.push({
      id: "staff-academy-training",
      tone: "alert",
      metric: String(freeSlotCount),
      title: "Formation du staff disponible",
      detail: eligibleMemberCount === 1
        ? "Un membre du staff peut être formé à l’Académie des métiers."
        : `${eligibleMemberCount} membres du staff peuvent être formés à l’Académie des métiers.`,
      href: "/jeu/staff?onglet=formations#staff-academy-training",
    });
  }

  const federationConstruction = snapshot.federationConstructionOpportunity;
  const federalProject = federationConstruction?.projects[0];
  if (federationConstruction && federalProject) {
    const count = federationConstruction.projects.length;
    const details = `${federalProject.name} · niveau ${federalProject.targetLevel} · ${formatAssistantCurrency(federalProject.cost)}`;
    alerts.push({
      id: "federation-infrastructure-construction",
      tone: "alert",
      metric: String(count),
      title: pluralize(count, "Construction fédérale possible", "Constructions fédérales possibles"),
      detail: federalProject.requiresArchitect ? `${details} · avec un architecte` : details,
      href: `/jeu/federations/${federationConstruction.countryCode.toLowerCase()}?onglet=infrastructures`,
    });
  }

  if (snapshot.lowFormCount > 0) {
    alerts.push({
      id: "low-form",
      tone: "alert",
      metric: String(snapshot.lowFormCount),
      title: pluralize(snapshot.lowFormCount, "coureur en forme basse", "coureurs en forme basse"),
      detail: `Sous votre seuil de ${snapshot.minimumForm} % de forme.`,
      href: "/jeu/centre-de-soin?onglet=nutrition",
    });
  }

  if (snapshot.overweightRiders?.length) {
    const availableRiders = snapshot.overweightRiders.filter(rider =>
      getWeightProgramCooldownDays(rider.lastWeightProgramDate ?? null, snapshot.gameDate) === 0,
    );
    const riders = availableRiders.filter(rider => !rider.isUnderweight);
    const underweight = availableRiders.filter(rider => rider.isUnderweight);
    if (underweight.length > 0) alerts.push({
      id: "underweight-riders", tone: "alert", metric: String(underweight.length),
      title: pluralize(underweight.length, "coureur trop léger pour son profil", "coureurs trop légers pour leur profil"),
      detail: `${underweight.slice(0, 2).map(rider => `${rider.name} (${rider.profileLabel})`).join(", ")} · manque de puissance. Un programme d’athlétisation peut les aider.`,
      href: `/jeu/centre-de-soin?onglet=nutrition#nutrition-rider-${underweight[0].riderId}`,
    });
    const names = riders.slice(0, 2).map((rider) => `${rider.name} (${rider.profileLabel})`).join(", ");
    const penalizedCount = riders.filter((rider) => rider.overweightPhase === "penalty").length;
    const weightImpacts = [];
    if (penalizedCount > 0) {
      weightImpacts.push(`${penalizedCount} avec malus sur pavés, plat/sprint et CLM.`);
    } else if (riders.some((rider) => rider.overweightPhase !== "talent_fade")) {
      weightImpacts.push("Bonus réduit sur pavés, plat/sprint et CLM.");
    }
    if (riders.some((rider) => rider.overweightPhase === "talent_fade")) {
      weightImpacts.push("Effet de Force du gabarit réduit sur pavés, plat/sprint et CLM.");
    }
    const weightImpact = weightImpacts.join(" ");
    if (riders.length > 0) alerts.push({
      id: "overweight-riders",
      tone: "alert",
      metric: String(riders.length),
      title: pluralize(riders.length, "affûtage possible pour coureur en surpoids", "affûtage possible pour coureurs en surpoids"),
      detail: `${names}${riders.length > 2 ? ` et ${riders.length - 2} autre${riders.length > 3 ? "s" : ""}` : ""} · poids trop élevé pour leur profil. ${weightImpact}`,
      href: `/jeu/centre-de-soin?onglet=nutrition#nutrition-rider-${riders[0].riderId}`,
    });
  }

  if (snapshot.completedScoutingCount > 0) {
    alerts.push({
      id: "completed-scouting",
      tone: "alert",
      metric: String(snapshot.completedScoutingCount),
      title: pluralize(snapshot.completedScoutingCount, "rapport de scouting prêt", "rapports de scouting prêts"),
      detail: "Les candidats peuvent être consultés.",
      href: "/jeu/centre-de-formation?onglet=scouting",
    });
  }

  if (snapshot.availableScoutCount > 0) {
    alerts.push({
      id: "available-scouts",
      tone: "alert",
      metric: String(snapshot.availableScoutCount),
      title: pluralize(
        snapshot.availableScoutCount,
        "scout disponible",
        "scouts disponibles",
      ),
      detail: "Une nouvelle mission de détection peut être lancée.",
      href: "/jeu/centre-de-formation?onglet=scouting",
    });
  }

  if (snapshot.juniorManualTrainingDueCount > 0) {
    const isMorning = snapshot.juniorManualTrainingSlot === "manual_am";
    alerts.push({
      id: "junior-manual-training",
      tone: "alert",
      metric: String(snapshot.juniorManualTrainingDueCount),
      title: pluralize(
        snapshot.juniorManualTrainingDueCount,
        "entraînement junior à réaliser",
        "entraînements juniors à réaliser",
      ),
      detail: `La séance manuelle du ${isMorning ? "matin" : "soir"} est toujours en attente.`,
      href: "/jeu/centre-de-formation?onglet=ecole",
    });
  }

  if (snapshot.pendingSelectionCount > 0) {
    const autoConfirm = gameYear >= FEDERATION_CALLUP_AUTO_CONFIRM_SEASON;
    alerts.push({
      id: "pending-selections",
      tone: "alert",
      metric: String(snapshot.pendingSelectionCount),
      title: autoConfirm
        ? pluralize(snapshot.pendingSelectionCount, "convocation en attente", "convocations en attente")
        : pluralize(snapshot.pendingSelectionCount, "sélection à confirmer", "sélections à confirmer"),
      detail: autoConfirm
        ? "Sans réponse, les coureurs éligibles et disponibles seront inscrits."
        : "Une décision du DS est attendue.",
      href: "/jeu/selections-internationales",
    });
  }

  if (
    snapshot.federationSelectionReminderCount > 0 &&
    snapshot.federationSelectionReminderCountryCode
  ) {
    const deadline = formatFederationSelectionReminderDeadline(
      snapshot.federationSelectionReminderNextClosesAt,
    );
    const nextSelection = snapshot.federationSelectionReminderNextLabel
      ? `Prochaine : ${snapshot.federationSelectionReminderNextLabel}`
      : "Une liste nationale reste à publier";

    alerts.push({
      id: "federation-selection-reminder",
      tone: "alert",
      metric: String(snapshot.federationSelectionReminderCount),
      title: pluralize(
        snapshot.federationSelectionReminderCount,
        "convocation fédérale à finaliser",
        "convocations fédérales à finaliser",
      ),
      detail: `${nextSelection} · échéance ${deadline}.`,
      href: `/jeu/federations/${snapshot.federationSelectionReminderCountryCode.toLowerCase()}?onglet=selections`,
    });
  }

  const election = snapshot.federationVoteReminder;
  const electionClosesAt = election ? Date.parse(election.closesAt) : NaN;
  if (election && electionClosesAt > now.getTime()) {
    const deadline = FEDERATION_VOTE_DEADLINE_FORMAT.format(electionClosesAt);
    const applications = election.phase === "applications";
    alerts.push({
      id: applications ? "federation-candidacy-reminder" : "federation-vote-reminder",
      tone: "alert",
      metric: applications ? election.countryCode : "Vote",
      title: applications ? "Candidatures fédérales ouvertes" : "Vote fédéral ouvert",
      detail: applications
        ? `Postuler ou décliner avant le ${deadline}.`
        : `Élection du président · clôture ${deadline}.`,
      href: `/jeu/federations/${election.countryCode.toLowerCase()}?onglet=governance#election-federale`,
      keepVisible: true,
    });
  }

  const routeReminder = snapshot.nationalChampionshipRouteReminder;
  const routeClosesAt = routeReminder ? Date.parse(routeReminder.closesAt) : NaN;
  if (routeReminder && routeClosesAt > now.getTime()) {
    const deadline = FEDERATION_VOTE_DEADLINE_FORMAT.format(routeClosesAt - 60_000);
    alerts.push({
      id: "national-championship-route-reminder",
      tone: "alert",
      metric: "CN",
      title: "Profil du championnat national à choisir",
      detail: `Saison ${routeReminder.targetGameYear} · choix jusqu’au ${deadline}.`,
      href: `/jeu/federations/${routeReminder.countryCode.toLowerCase()}?onglet=races#championnat-national`,
    });
  }

  if (snapshot.pendingDirectOfferCount > 0) {
    alerts.push({
      id: "pending-direct-offers",
      tone: "alert",
      metric: String(snapshot.pendingDirectOfferCount),
      title: pluralize(snapshot.pendingDirectOfferCount, "offre de transfert à traiter", "offres de transfert à traiter"),
      detail: "Une autre équipe attend votre réponse.",
      href: "/jeu/transferts?onglet=offres",
    });
  }

  if (snapshot.sponsorSignatureAvailable) {
    alerts.push({
      id: "sponsor-signature",
      tone: "alert",
      metric: getSponsorSeasonLabel(snapshot.sponsorTargetSeasonName),
      title: "Signature Sponsoring possible",
      detail: "Trois offres peuvent être comparées et signées dès maintenant.",
      href: "/jeu/sponsoring",
    });
  }

  if (snapshot.sponsorRenewalAvailable) {
    alerts.push({
      id: "sponsor-renewal",
      tone: "alert",
      metric: getSponsorSeasonLabel(snapshot.sponsorTargetSeasonName),
      title: "Renouvellement sponsor disponible",
      detail: "Votre sponsor actuel et deux alternatives attendent votre décision.",
      href: "/jeu/sponsoring",
    });
  }

  if (snapshot.secondarySponsorSignatureAvailable) {
    alerts.push({
      id: "secondary-sponsor-signature",
      tone: "alert",
      metric: getSponsorSeasonLabel(snapshot.secondarySponsorTargetSeasonName ?? null),
      title: "Signature sponsor secondaire disponible",
      detail: "Trois offres peuvent être comparées et signées dès maintenant.",
      href: "/jeu/sponsoring?onglet=secondaire",
    });
  }

  if (snapshot.sponsorJerseyChangeAvailable) {
    const seasonLabel = getSponsorSeasonLabel(snapshot.sponsorTargetSeasonName);
    alerts.push({
      id: "sponsor-jersey-change",
      tone: "alert",
      metric: seasonLabel,
      title: `Changement de maillot ${seasonLabel} possible`,
      detail: "Choisissez l’un des trois modèles avant le changement de saison.",
      href: "/jeu/sponsoring",
    });
  }

  if (snapshot.equipmentPartnerSignatureAvailable) {
    alerts.push({
      id: "equipment-partner-signature",
      tone: "alert",
      metric: "200+",
      title: "Contrat équipementier disponible",
      detail: "Choisissez votre partenaire technique pour les deux prochaines saisons.",
      href: "/jeu/materiel/equipementier",
    });
  }

  if (
    snapshot.federationEquipmentSelectionRequired &&
    snapshot.federationEquipmentCountryCode
  ) {
    alerts.push({
      id: "federation-equipment-selection",
      tone: "alert",
      metric: "SAISON",
      title: "Équipementier national à choisir",
      detail:
        "Votre sélection n’a encore aucune dotation. Le choix est définitif pour la saison et s’applique aux internationaux pros et juniors.",
      href: `/jeu/federations/${snapshot.federationEquipmentCountryCode.toLowerCase()}?onglet=equipment`,
    });
  }

  if (snapshot.riderRecruitmentMatchCount > 0) {
    alerts.push({
      id: "rider-recruitment-matches",
      tone: "alert",
      metric: String(snapshot.riderRecruitmentMatchCount),
      title: pluralize(
        snapshot.riderRecruitmentMatchCount,
        "coureur correspondant à votre recherche",
        "coureurs correspondant à votre recherche",
      ),
      detail: "Disponible aux enchères selon vos critères personnalisés.",
      href: "/jeu/transferts?onglet=quotidiennes",
    });
  }

  if (snapshot.staffRecruitmentMatchCount > 0) {
    alerts.push({
      id: "staff-recruitment-matches",
      tone: "alert",
      metric: String(snapshot.staffRecruitmentMatchCount),
      title: pluralize(
        snapshot.staffRecruitmentMatchCount,
        "profil de staff correspondant à votre recherche",
        "profils de staff correspondant à votre recherche",
      ),
      detail: "Disponible sur le marché selon vos critères personnalisés.",
      href: STAFF_RECRUITMENT_ALERTS_HREF,
    });
  }

  if (snapshot.availableRndEngineerCount > 0) {
    alerts.push({
      id: "available-rnd-engineers",
      tone: "alert",
      metric: String(snapshot.availableRndEngineerCount),
      title: pluralize(
        snapshot.availableRndEngineerCount,
        "ingénieur R&D disponible",
        "ingénieurs R&D disponibles",
      ),
      detail: "Une pièce libre peut être confiée au laboratoire pour créer ou améliorer un prototype.",
      href: "/jeu/materiel/laboratoire",
    });
  }

  if (snapshot.nextSeasonRosterOverflowCount > 0) {
    alerts.push({
      id: "next-season-roster-overflow",
      tone: "alert",
      metric: String(snapshot.nextSeasonRosterOverflowCount),
      title: pluralize(
        snapshot.nextSeasonRosterOverflowCount,
        "place de trop prévue à J1",
        "places de trop prévues à J1",
      ),
      detail: `${snapshot.nextSeasonRosterProjectedCount} coureurs sont prévus pour la saison suivante. À J1, toutes les promotions programmées seront appliquées. Si l’effectif dépasse le plafond, vous choisirez les coureurs à libérer avant de pouvoir inscrire votre équipe en course.`,
      href: "/jeu/centre-de-formation?onglet=ecole",
    });
  }

  if (snapshot.contractRenewalCount > 0) {
    alerts.push({
      id: "contract-renewals",
      tone: "alert",
      metric: String(snapshot.contractRenewalCount),
      title: pluralize(snapshot.contractRenewalCount, "contrat à renouveler", "contrats à renouveler"),
      detail: "Aucun engagement n’est prévu pour la saison suivante.",
      href: "/jeu/effectif?vue=contrats",
      keepVisible: true,
    });
  }

  if (snapshot.youthAlertCount > 0) {
    alerts.push({
      id: "youth-alerts",
      tone: "alert",
      metric: String(snapshot.youthAlertCount),
      title: pluralize(
        snapshot.youthAlertCount,
        "junior de 18 ans en attente d’une décision",
        "juniors de 18 ans en attente d’une décision",
      ),
      detail: "Choisissez quels juniors signer pour la saison prochaine.",
      href: "/jeu/centre-de-formation?onglet=ecole&age=18",
    });
  }

  if (cashBalance !== null && cashBalance < 0) {
    const moralePenalty = getFinancialMoralePenalty(cashBalance, isProfessionalTeam);
    alerts.push({
      id: "negative-cash",
      tone: "alert",
      metric: "€",
      title: "Trésorerie négative",
      detail: moralePenalty > 0
        ? `Dès le troisième jour consécutif de découvert, risque de −${moralePenalty} point${moralePenalty > 1 ? "s" : ""} de moral par coureur tous les 3 jours. Plafond : −12 sur la saison. Consultez les échéances et les leviers disponibles.`
        : "Consultez les échéances et les leviers disponibles.",
      href: "/jeu/finances",
    });
  }

  if (snapshot.zeroTrainingCount > 0) {
    alerts.push({
      id: "zero-training",
      tone: "alert",
      metric: String(snapshot.zeroTrainingCount),
      title: pluralize(snapshot.zeroTrainingCount, "coureur à 0 % d’entraînement", "coureurs à 0 % d’entraînement"),
      detail: "Aucun travail programmé au prochain passage.",
      href: "/jeu/entrainement?filtre=sans-entrainement",
    });
  }

  for (const [index, target] of (snapshot.trainingCapAlerts ?? []).entries()) {
    const stat = RIDER_RATING_AXES.find((axis) => axis.key === target.stat);
    if (!stat) continue;
    alerts.push({
      id: `training-cap:${target.riderId}`,
      tone: "alert",
      metric: stat.shortLabel,
      title: target.riderName,
      detail: `Plafond d’entraînement atteint en ${stat.label} (${target.cap})`,
      href: `/jeu/entrainement#training-rider-${target.riderId}`,
      keepVisible: index === 0,
    });
  }

  const outOfStockProducts = snapshot.fanClubOutOfStockProductCodes;
  if (snapshot.fanClubShopLevel > 0 && (
    outOfStockProducts ? outOfStockProducts.length > 0 : snapshot.fanClubStockCount === 0
  )) {
    alerts.push({
      id: "fan-club-out-of-stock",
      tone: "alert",
      metric: outOfStockProducts ? String(outOfStockProducts.length) : "0",
      title: outOfStockProducts
        ? pluralize(outOfStockProducts.length, "article en rupture de stock", "articles en rupture de stock")
        : "Stock de la boutique épuisé",
      detail: outOfStockProducts
        ? `${outOfStockProducts.map((code) => FAN_CLUB_PRODUCTS.find((product) => product.id === code)?.name ?? code).join(", ")}. Réapprovisionnez ces articles pour reprendre leurs ventes.`
        : "Réapprovisionnez le magasin pour reprendre les ventes quotidiennes.",
      href: "/jeu/fan-club?onglet=magasin",
    });
  }

  if (raceRosterAlerts.length > 0) {
    const prioritizedAlert = raceRosterAlerts[0]!;
    const actionableCount = raceRosterAlerts.length;

    alerts.push({
      id: "race-roster-alerts",
      tone: "alert",
      metric: String(actionableCount),
      title: pluralize(
        actionableCount,
        "start-list à corriger",
        "start-lists à corriger",
      ),
      detail: `Prochaine : ${prioritizedAlert.raceName} · ${prioritizedAlert.detail}`,
      href: prioritizedAlert.href,
    });
  }

  if (raceRegistrationAlerts.length > 0) {
    const prioritizedAlert = raceRegistrationAlerts[0]!;
    const actionableCount = raceRegistrationAlerts.length;

    alerts.push({
      id: "low-reputation-registrations",
      tone: "alert",
      metric: String(actionableCount),
      title: pluralize(
        actionableCount,
        "inscription de course accessible aujourd’hui",
        "inscriptions de courses accessibles aujourd’hui",
      ),
      detail: `Prochaine : ${prioritizedAlert.raceName} (J${prioritizedAlert.dayNumber}) · Inscrivez-vous pour augmenter votre réputation.`,
      href: prioritizedAlert.href,
    });
  }

  const priority = (line: DashboardAssistantLine) => {
    // Use the real deadline already returned by the summary, never another read.
    const closesAt = snapshot.federationSelectionReminderNextClosesAt;
    const remaining = closesAt ? Date.parse(closesAt) - now.getTime() : NaN;
    if (line.id === "federation-selection-reminder" && remaining > 0 && remaining <= 2 * 60 * 60 * 1000) return -1;
    return getAlertPriority(line.id);
  };
  alerts.sort((left, right) => priority(left) - priority(right));

  if (!alerts.length) {
    alerts.push({
      id: "all-clear",
      tone: "success",
      metric: "✓",
      title: "Aucune alerte prioritaire",
      detail: "Votre équipe est à jour sur les points suivis.",
      href: null,
    });
  }

  const information: DashboardAssistantLine[] = [
    {
      id: "senior-training",
      tone: "info",
      metric: String(snapshot.seniorCompletedCount),
      title: "Rapport quotidien des seniors",
      detail:
        snapshot.seniorSessionCount > 0
          ? `${snapshot.seniorCompletedCount}/${snapshot.seniorSessionCount} séances · ${formatProgressCount(snapshot.seniorProgressCount)}`
          : "La séance du jour n’a pas encore été traitée.",
      href: "/jeu/entrainement/rapport",
    },
  ];

  if (snapshot.juniorRiderCount > 0) {
    information.push({
      id: "junior-training",
      tone: "info",
      metric: String(snapshot.juniorTrainedRiderCount),
      title: "Rapport quotidien des juniors",
      detail: `${snapshot.juniorTrainedRiderCount}/${snapshot.juniorRiderCount} entraînés · ${formatProgressCount(snapshot.juniorProgressCount)}`,
      href: "/jeu/centre-de-formation/rapport-entrainement",
    });
  }

  if (snapshot.formCampReport && snapshot.formCampReport.riderCount > 0) {
    const report = snapshot.formCampReport;
    information.push({
      id: "form-camp-report",
      tone: "info",
      metric: String(report.riderCount),
      title: "Compte rendu des stages de forme",
      detail: `Bilan de J${report.dayNumber} · ${pluralize(report.riderCount, "1 coureur", `${report.riderCount} coureurs`)} · +${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(report.totalFormGain)} points de forme reçus au total`,
      href: `/jeu/centre-de-soin/rapport-stages?jour=${report.dayNumber}`,
    });
  }

  if (snapshot.fanClubShopLevel > 0) {
    information.push({
      id: "fan-club-sales-report",
      tone: "info",
      metric: snapshot.fanClubSalesProcessedToday
        ? String(snapshot.fanClubTodayUnitsSold)
        : "…",
      title: "Rapport des ventes du jour",
      detail: snapshot.fanClubSalesProcessedToday
        ? `${formatAssistantCurrency(snapshot.fanClubTodayRevenue)} de recettes · ${pluralize(snapshot.fanClubTodayUnitsSold, "1 article vendu", `${snapshot.fanClubTodayUnitsSold} articles vendus`)}`
        : "Le CR quotidien sera disponible après le règlement programmé.",
      href: "/jeu/fan-club/rapport-ventes",
    });
  }

  information.push({
    id: "auctions",
    tone: "info",
    metric: String(snapshot.auctionCount),
    title: pluralize(snapshot.auctionCount, "coureur actuellement aux enchères", "coureurs actuellement aux enchères"),
    detail: buildAuctionDetail(snapshot),
    href: "/jeu/transferts?onglet=quotidiennes",
  });

  if (snapshot.watchedAuctionClosingCount > 0) {
    information.push({
      id: "watched-auctions-closing",
      tone: "info",
      metric: String(snapshot.watchedAuctionClosingCount),
      title: pluralize(snapshot.watchedAuctionClosingCount, "enchère suivie bientôt clôturée", "enchères suivies bientôt clôturées"),
      detail: "Clôture dans moins de deux heures.",
      href: "/jeu/transferts?onglet=quotidiennes",
    });
  }

  if (snapshot.staffMarketCount > 0) {
    information.push({
      id: "staff-market",
      tone: "info",
      metric: String(snapshot.staffMarketCount),
      title: "Profils disponibles sur le marché du staff",
      detail: "Le marché commun a été actualisé aujourd’hui.",
      href: "/jeu/staff?onglet=marche",
    });
  }

  if (snapshot.preparationReminderCount > 0) {
    information.push({
      id: "race-preparation-reminder",
      tone: "info",
      metric: String(snapshot.preparationReminderCount),
      title: pluralize(snapshot.preparationReminderCount, "course proche à préparer", "courses proches à préparer"),
      detail: "Rappel : vérifiez stratégie, rôles et matériel.",
      href: "/jeu/preparation-course?priorite=prochaine",
    });
  }

  if (rewardCount > 0) {
    information.push({
      id: "rewards",
      tone: "info",
      metric: String(rewardCount),
      title: pluralize(rewardCount, "récompense disponible", "récompenses disponibles"),
      detail: "Objectifs, trophées ou gain quotidien à récupérer.",
      href: "/jeu/objectifs",
    });
  }

  // Near-term actions precede routine reports without adding more alert rows.
  const informationPriority = (line: DashboardAssistantLine) =>
    line.id === "watched-auctions-closing" ? 0 : line.id === "race-preparation-reminder" ? 1 : 2;
  information.sort((left, right) => informationPriority(left) - informationPriority(right));
  return { alerts, information };
}

export function getPendingInfrastructureOrientations({
  infrastructureLevels,
  selectedInfrastructureCodes,
}: {
  infrastructureLevels: readonly {
    infrastructureCode: string;
    level: number;
  }[];
  selectedInfrastructureCodes: readonly string[];
}): DashboardInfrastructureOrientation[] {
  const levelByInfrastructureCode = new Map(
    infrastructureLevels.map(({ infrastructureCode, level }) => [
      infrastructureCode,
      Number.isFinite(level) ? Math.max(0, Math.trunc(level)) : 0,
    ]),
  );
  const selectedCodes = new Set(selectedInfrastructureCodes);

  return TEAM_INFRASTRUCTURE_SPECIALIZATION_PROPOSALS.flatMap(
    (proposal): DashboardInfrastructureOrientation[] => {
      const level = levelByInfrastructureCode.get(proposal.buildingCode) ?? 0;

      if (
        level < INFRASTRUCTURE_SPECIALIZATION_UNLOCK_LEVEL ||
        selectedCodes.has(proposal.buildingCode)
      ) {
        return [];
      }

      return [
        {
          infrastructureCode: proposal.buildingCode,
          buildingName: proposal.buildingName,
          level,
        },
      ];
    },
  );
}

export function formatDashboardAssistantDate(value: string): string {
  const formatted = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Paris",
  }).format(new Date(`${value}T12:00:00Z`));

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatFederationSelectionReminderDeadline(
  value: string | null,
): string {
  if (!value) return "à confirmer";
  const deadline = new Date(value);
  if (Number.isNaN(deadline.getTime())) return "à confirmer";

  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  }).format(deadline);
}

export function getDashboardRaceRosterAlerts(
  calendar: SeasonRaceCalendar | null,
  now = new Date(),
): DashboardRaceRosterAlert[] {
  if (!calendar) return [];

  return calendar.editions
    .flatMap((edition): DashboardRaceRosterAlert[] => {
      const registration = edition.currentTeamRegistration;
      const firstDepartureStage = [...edition.stages]
        .filter((stage) => stage.status !== "cancelled")
        .sort(
          (left, right) =>
            left.dayNumber - right.dayNumber ||
            left.stageNumber - right.stageNumber,
        )[0];

      if (
        edition.competitionType !== "standard" ||
        registration?.status !== "accepted" ||
        registration.rosterCount >= edition.minimumRosterSize ||
        !firstDepartureStage ||
        !isUnderfilledRaceRosterCorrectionOpen({
          edition,
          currentDayNumber: calendar.currentDayNumber,
          now,
        })
      ) {
        return [];
      }

      const missingCount = edition.minimumRosterSize - registration.rosterCount;
      const dayNumber = firstDepartureStage.dayNumber;

      return [
        {
          id: `race-roster-alert:${edition.id}`,
          raceName: edition.name,
          metric: `${registration.rosterCount}/${edition.minimumRosterSize}`,
          title: `Start-list à corriger · ${edition.name}`,
          detail: `${pluralize(missingCount, "1 coureur manque", `${missingCount} coureurs manquent`)} avant le départ à J${dayNumber}.`,
          href: getRaceRegistrationHref(edition.slug),
          dayNumber,
          prestigeRank: edition.prestigeRank,
        },
      ];
    })
    .sort(
      (left, right) =>
        left.dayNumber - right.dayNumber ||
        left.prestigeRank - right.prestigeRank ||
        left.raceName.localeCompare(right.raceName, "fr") ||
        left.id.localeCompare(right.id),
    );
}

export function getDashboardLowReputationRegistrationAlerts(
  calendar: SeasonRaceCalendar | null,
  reputationPoints: number,
  now = new Date(),
): DashboardRaceRegistrationAlert[] {
  if (!calendar || reputationPoints >= 30) return [];

  return calendar.editions
    .flatMap((edition): DashboardRaceRegistrationAlert[] => {
      const firstStage = [...edition.stages]
        .filter((stage) => stage.status !== "cancelled")
        .sort(
          (left, right) =>
            left.dayNumber - right.dayNumber ||
            left.stageNumber - right.stageNumber,
        )[0];
      const closesAt =
        edition.categoryCode === "elite"
          ? edition.wildcardClosesAt
          : edition.registrationClosesAt;

      if (
        edition.competitionType !== "standard" ||
        edition.currentTeamRegistration !== null ||
        edition.status === "cancelled" ||
        edition.status === "completed" ||
        edition.status === "in_progress" ||
        !firstStage ||
        isRaceEditionPast({
          edition,
          currentDayNumber: calendar.currentDayNumber,
        }) ||
        getRegistrationAvailability({
          policy: edition.registrationPolicy,
          closesAt,
          minimumReputation: edition.minimumReputation,
          reputationPoints,
          now,
        }) !== "open"
      ) {
        return [];
      }

      return [
        {
          id: `low-reputation-registration:${edition.id}`,
          raceName: edition.name,
          href: getRaceRegistrationHref(edition.slug),
          dayNumber: firstStage.dayNumber,
          prestigeRank: edition.prestigeRank,
        },
      ];
    })
    .sort(
      (left, right) =>
        left.dayNumber - right.dayNumber ||
        left.prestigeRank - right.prestigeRank ||
        left.raceName.localeCompare(right.raceName, "fr") ||
        left.id.localeCompare(right.id),
    );
}

function buildAuctionDetail(snapshot: DashboardAssistantSnapshot): string {
  if (snapshot.auctionCount === 0) return "Aucune vente ouverte pour le moment.";

  const categories = [
    snapshot.dailyAuctionCount > 0
      ? `${snapshot.dailyAuctionCount} quotidiennes`
      : null,
    snapshot.directorAuctionCount > 0
      ? `${snapshot.directorAuctionCount} entre DS`
      : null,
  ].filter((entry): entry is string => Boolean(entry));
  const closeLabel = snapshot.nextAuctionCloseAt
    ? ` · prochaine clôture ${new Intl.DateTimeFormat("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Paris",
      }).format(new Date(snapshot.nextAuctionCloseAt))}`
    : "";

  return `${categories.join(" · ")}${closeLabel}`;
}

function formatProgressCount(count: number): string {
  return pluralize(count, "1 progression", `${count} progressions`);
}

function formatAssistantCurrency(amount: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function getAlertPriority(id: string): number {
  if (id.startsWith("naturalization:")) return ALERT_PRIORITY.indexOf("naturalization");
  if (id.startsWith("training-cap:")) return ALERT_PRIORITY.indexOf("training-cap");
  if (id.startsWith("race-roster-alert:")) {
    return ALERT_PRIORITY.indexOf("race-roster-alerts");
  }
  if (id.startsWith("infrastructure-orientation:")) {
    return ALERT_PRIORITY.indexOf("infrastructure-orientation");
  }
  const priority = ALERT_PRIORITY.indexOf(
    id as (typeof ALERT_PRIORITY)[number],
  );
  return priority === -1 ? ALERT_PRIORITY.length : priority;
}

function getSponsorSeasonLabel(seasonName: string | null): string {
  const gameYear = seasonName?.match(/\d+/)?.[0];
  return gameYear ? `S${gameYear}` : "S+1";
}

function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}
