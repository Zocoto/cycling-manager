import { gameSeasonDayCount, LEGACY_SEASON_DAY_COUNT } from "@/lib/game/season-clock";
import { OLYMPIC_ROAD_LABEL } from "./federation-olympic-programme";
import type { RaceStageSegment } from "./race-profiles";
import type { RiderSimulationInput } from "./race-simulation";
import type { HomeAdvantageProgramSpecialization } from "./federation-infrastructure-effects";
import type { RaceTeamStrategy } from "./race-strategy";
import type { RaceTacticalBriefing } from "./race-tactics";
import type { TimeTrialRiderPlan } from "./time-trial-preparation";

export const RACE_CATEGORY_CODES = [
  "elite",
  "world",
  "continental",
  "national",
  "regional",
  "local",
] as const;

export const RACE_DAY_SLOTS = ["early", "late"] as const;

export const DASHBOARD_RACE_HORIZON_DAYS = 4;

export type RaceDaySlot = (typeof RACE_DAY_SLOTS)[number];

export const RACE_DAY_SLOT_CONFIG: Record<
  RaceDaySlot,
  {
    label: string;
    calendarLabel: "AM" | "PM";
    shortLabel: string;
    departureLabel: string;
    registrationCutoffLabel: string;
    departureHour: number;
    registrationCutoffHour: number;
  }
> = {
  early: {
    label: "Matin",
    calendarLabel: "AM",
    shortLabel: "14 h",
    departureLabel: "Départ à 14 h",
    registrationCutoffLabel: "Inscriptions figées à 8 h",
    departureHour: 14,
    registrationCutoffHour: 8,
  },
  late: {
    label: "Après-midi",
    calendarLabel: "PM",
    shortLabel: "18 h",
    departureLabel: "Départ à 18 h",
    registrationCutoffLabel: "Inscriptions figées à 12 h",
    departureHour: 18,
    registrationCutoffHour: 12,
  },
};

export type RaceCategoryCode = (typeof RACE_CATEGORY_CODES)[number];

export const RACE_CATEGORY_REPUTATION_THRESHOLDS = {
  continental: 100,
  world: 200,
} as const satisfies Partial<Record<RaceCategoryCode, number>>;

export function getRaceCategoryReputationThreshold(
  categoryCode: RaceCategoryCode,
): number | null {
  return categoryCode === "continental" || categoryCode === "world"
    ? RACE_CATEGORY_REPUTATION_THRESHOLDS[categoryCode]
    : null;
}

export type RaceFormat = "one_day" | "stage_race";

export type RaceCompetitionType =
  | "standard"
  | "national_road"
  | "national_time_trial"
  | "continental_championship"
  | "world_championship"
  | "nations_cup";

export function isInternationalChampionshipEdition(
  edition: Pick<RaceCalendarEdition, "competitionType">,
): boolean {
  return (
    edition.competitionType === "continental_championship" ||
    edition.competitionType === "world_championship"
  );
}

export function isProfessionalNationsCupEdition(
  edition: Pick<
    RaceCalendarEdition,
    "competitionType" | "isJuniorChampionship"
  >,
): boolean {
  return (
    edition.competitionType === "nations_cup" &&
    edition.isJuniorChampionship !== true
  );
}

export function isFederationSelectionEdition(
  edition: Pick<RaceCalendarEdition, "competitionType">,
): boolean {
  return (
    isInternationalChampionshipEdition(edition) ||
    edition.competitionType === "nations_cup"
  );
}

export type RaceProfileType =
  "flat" | "sprint" | "hilly" | "mountain" | "cobbles" | "time_trial" | "mixed";

export const CALENDAR_RACE_PROFILES = ["flat", "hilly", "mountain", "cobbles", "time_trial", "mixed"] as const;
export type CalendarRaceProfile = (typeof CALENDAR_RACE_PROFILES)[number];

/** Display annotation only: never a simulation profile or equipment domain. */
export type RaceProfileVariant = "sprint_cobbles" | "selective_cobbles" | "hilly_cobbles" | "flat_hilly";

export type RegistrationPolicy = "open" | "criteria_pending" | "closed";

export type RaceStageType =
  "road" | "individual_time_trial" | "team_time_trial" | "prologue";

export const RACE_STAGE_TYPE_LABELS: Record<RaceStageType, string> = {
  road: "Course en ligne",
  individual_time_trial: "CLM individuel",
  team_time_trial: "CLM par équipes",
  prologue: "Prologue individuel",
};

export type RaceStageStatus =
  "planned" | "in_progress" | "completed" | "cancelled";

export type RaceCalendarStage = {
  id: string;
  dayNumber: number;
  gameDayIndex?: number;
  stageNumber: number;
  name: string;
  stageType: RaceStageType;
  status: RaceStageStatus;
  profileType: RaceProfileType;
  profileVariant?: RaceProfileVariant | null;
  distanceKm: number;
  daySlot: RaceDaySlot;
  departureAt: string | null;
  segments: RaceStageSegment[];
  reconnaissanceBonuses?: Record<string, number>;
  riderRoleOverrides?: Record<string, RiderSimulationInput["role"]>;
  teamStrategies?: Record<string, RaceTeamStrategy>;
  teamTacticalBriefings?: Record<string, RaceTacticalBriefing>;
  timeTrialPlans?: Record<string, TimeTrialRiderPlan>;
};

export type RaceCalendarEdition = {
  id: string;
  status?:
    | "planned"
    | "registration_open"
    | "registration_closed"
    | "in_progress"
    | "completed"
    | "cancelled";
  raceId: string;
  slug: string;
  name: string;
  shortName: string | null;
  countryName: string;
  countryCode: string;
  continentCode?: string | null;
  categoryCode: RaceCategoryCode;
  categoryName: string;
  prestigeRank: number;
  raceFormat: RaceFormat;
  competitionType: RaceCompetitionType;
  isJuniorChampionship?: boolean;
  isNeutralHost?: boolean;
  calendarHref?: string;
  calendarGroup?: {
    kind: "nations_cup" | "continental_championships";
    editionCount: number;
    profileLabel: string;
    locationLabel: string;
    filterProfiles?: readonly CalendarRaceProfile[];
  };
  isGrandTour?: boolean;
  isMonument?: boolean;
  isSponsorObjective?: boolean;
  isSecondarySponsorObjective?: boolean;
  /** Rendering-only annotation; never used for access, scheduling or simulation. */
  sponsorInterest?: "objective" | "affinity";
  federationHomeAdvantageBonus?: number;
  federationHomeAdvantageSpecialization?: HomeAdvantageProgramSpecialization | null;
  registrationClosesAt: string | null;
  wildcardClosesAt: string | null;
  withdrawalClosesAt: string | null;
  detectionTeamsFinalizedAt?: string | null;
  registrationPolicy: RegistrationPolicy;
  minimumReputation: number | null;
  fieldLimit?: number | null;
  minimumRosterSize: number;
  maximumRosterSize: number;
  engagedRiderCount: number;
  engagedRiders: RiderSimulationInput[];
  /** Rendering-only club membership for list ordering; never used by simulations. */
  currentTeamRiderIds?: string[];
  /**
   * Nombre de coureurs appartenant à l'équipe du DS courant et présents sur
   * la start-list fédérale. Les inscriptions de club continuent d'utiliser
   * `currentTeamRegistration`.
   */
  currentTeamInternationalRiderCount?: number;
  currentTeamRegistration: {
    status: "pending" | "accepted" | "rejected" | "withdrawn";
    rosterCount: number;
  } | null;
  stages: RaceCalendarStage[];
};

/**
 * Elite races have two independent cutoffs: the normal registration cutoff
 * for Elite teams and the earlier Wild Card cutoff for non-Elite teams.
 * Callers that know the team's division should pass it explicitly; generic
 * calendar views keep the Wild Card cutoff so that an amateur team cannot
 * miss its application window.
 */
export function getRaceRegistrationDeadline({
  edition,
  divisionCode,
}: {
  edition: Pick<
    RaceCalendarEdition,
    "categoryCode" | "competitionType" | "registrationClosesAt" | "wildcardClosesAt"
  >;
  divisionCode?: string | null;
}) {
  if (
    edition.categoryCode === "elite" &&
    edition.competitionType === "standard" &&
    divisionCode !== "elite"
  ) {
    return edition.wildcardClosesAt;
  }

  return edition.registrationClosesAt;
}

type FederationCalendarGroupConfiguration = {
  kind: NonNullable<RaceCalendarEdition["calendarGroup"]>["kind"];
  name: string;
  shortName: string;
  href: string;
  profileLabel: string;
  locationLabel: string;
  matches: (edition: RaceCalendarEdition) => boolean;
};

const FEDERATION_CALENDAR_GROUPS: FederationCalendarGroupConfiguration[] = [
  {
    kind: "continental_championships",
    name: "Championnats continentaux",
    shortName: "CC",
    href: "/jeu/championnats-internationaux#championnats-continentaux",
    profileLabel: "Route & CLM · 5 continents",
    locationLabel: "Sélections professionnelles",
    matches: (edition) =>
      edition.competitionType === "continental_championship" &&
      edition.isJuniorChampionship !== true,
  },
  {
    kind: "nations_cup",
    name: "Nations Cup",
    shortName: "Nations Cup",
    href: "/jeu/nations-cup",
    profileLabel: "Montagne · Vallons · Sprint · Pavés · CLM",
    locationLabel: "5 épreuves",
    matches: (edition) =>
      edition.competitionType === "nations_cup" &&
      edition.isJuniorChampionship !== true,
  },
];

/**
 * Condense les blocs fédéraux professionnels dans le calendrier uniquement.
 * Les éditions sources restent intactes pour les simulations, sélections et
 * résultats ; la tuile synthétique ne sert qu'à ouvrir leur page commune.
 */
export function consolidateFederationCalendarEditions(
  editions: readonly RaceCalendarEdition[],
): RaceCalendarEdition[] {
  const professionalEditions = editions.filter(
    (edition) => edition.isJuniorChampionship !== true,
  );
  const groupedEditionIds = new Set<string>();
  const groupedEditions = FEDERATION_CALENDAR_GROUPS.flatMap(
    (configuration): RaceCalendarEdition[] => {
      const sourceEditions = professionalEditions
        .filter(configuration.matches)
        .sort(compareCalendarEditionsBySchedule);
      if (sourceEditions.length === 0) return [];

      for (const edition of sourceEditions) groupedEditionIds.add(edition.id);

      return [createFederationCalendarGroup(sourceEditions, configuration)];
    },
  );

  return [
    ...professionalEditions.filter(
      (edition) => !groupedEditionIds.has(edition.id),
    ),
    ...groupedEditions,
  ].sort(compareCalendarEditionsBySchedule);
}

function createFederationCalendarGroup(
  sourceEditions: RaceCalendarEdition[],
  configuration: FederationCalendarGroupConfiguration,
): RaceCalendarEdition {
  const representative = sourceEditions[0]!;
  // The programme is edition-specific; never rename shared historical races.
  const olympic = configuration.kind === "nations_cup" && sourceEditions.every(
    (edition) => edition.name.startsWith("Jeux quadriennaux"));
  if (olympic) configuration = { ...configuration, name: "Jeux quadriennaux", shortName: "Jeux quadriennaux",
    profileLabel: "Montagne · Vallons · Pavés · Final plat", locationLabel: "1 épreuve" };
  const sourceStages = sourceEditions
    .flatMap((edition) => edition.stages)
    .sort(
      (left, right) =>
        left.dayNumber - right.dayNumber ||
        compareRaceDaySlots(left.daySlot, right.daySlot) ||
        left.stageNumber - right.stageNumber,
    );
  const representativeStage = sourceStages[0]!;
  const firstDayNumber = Math.min(
    ...sourceStages.map((stage) => stage.dayNumber),
  );
  const firstDayStages = sourceStages.filter(
    (stage) => stage.dayNumber === firstDayNumber,
  );
  const firstSlot = firstDayStages.some((stage) => stage.daySlot === "early")
    ? "early"
    : "late";
  const allCompleted = sourceEditions.every(
    (edition) => edition.status === "completed",
  );
  const anyInProgress = sourceEditions.some(
    (edition) => edition.status === "in_progress",
  );

  return {
    ...representative,
    id: `calendar-group:${configuration.kind}:${firstDayNumber}`,
    raceId: `calendar-group:${configuration.kind}`,
    slug: configuration.kind,
    name: configuration.name,
    shortName: configuration.shortName,
    countryName:
      configuration.kind === "continental_championships"
        ? "International"
        : representative.countryName,
    countryCode:
      configuration.kind === "continental_championships"
        ? "UN"
        : representative.countryCode,
    categoryName: configuration.name,
    status: allCompleted
      ? "completed"
      : anyInProgress
        ? "in_progress"
        : "planned",
    raceFormat: "one_day",
    calendarHref: configuration.href,
    isJuniorChampionship: false,
    isNeutralHost: sourceEditions.every((edition) => edition.isNeutralHost) || undefined,
    calendarGroup: {
      kind: configuration.kind,
      editionCount: olympic ? 1 : sourceEditions.length,
      profileLabel: configuration.profileLabel,
      locationLabel: configuration.locationLabel,
      filterProfiles: [...new Set(sourceEditions.flatMap(getEditionCalendarProfiles))],
    },
    registrationClosesAt: null,
    wildcardClosesAt: null,
    withdrawalClosesAt: null,
    registrationPolicy: "closed",
    minimumReputation: 0,
    fieldLimit: null,
    minimumRosterSize: Math.min(
      ...sourceEditions.map((edition) => edition.minimumRosterSize),
    ),
    maximumRosterSize: Math.max(
      ...sourceEditions.map((edition) => edition.maximumRosterSize),
    ),
    engagedRiderCount: sourceEditions.reduce(
      (total, edition) => total + edition.engagedRiderCount,
      0,
    ),
    engagedRiders: [],
    currentTeamInternationalRiderCount: sourceEditions.reduce(
      (total, edition) =>
        total + (edition.currentTeamInternationalRiderCount ?? 0),
      0,
    ),
    currentTeamRegistration: null,
    stages: [
      {
        ...representativeStage,
        id: `calendar-group-stage:${configuration.kind}:${firstDayNumber}`,
        dayNumber: firstDayNumber,
        stageNumber: 1,
        name: configuration.name,
        stageType: "road",
        status: allCompleted
          ? "completed"
          : anyInProgress
            ? "in_progress"
            : "planned",
        profileType: "mixed",
        distanceKm: sourceStages.reduce(
          (total, stage) => total + stage.distanceKm,
          0,
        ),
        daySlot: firstSlot,
        departureAt: null,
        segments: [],
      },
    ],
  };
}

function compareCalendarEditionsBySchedule(
  left: RaceCalendarEdition,
  right: RaceCalendarEdition,
) {
  const leftStage = left.stages[0];
  const rightStage = right.stages[0];
  if (!leftStage || !rightStage) return left.name.localeCompare(right.name, "fr");

  return (
    leftStage.dayNumber - rightStage.dayNumber ||
    compareRaceDaySlots(leftStage.daySlot, rightStage.daySlot) ||
    left.prestigeRank - right.prestigeRank ||
    left.name.localeCompare(right.name, "fr")
  );
}

export type GrandTourCalendarAccent = {
  key: "italy" | "france" | "spain";
  label: string;
  color: string;
};

const GRAND_TOUR_CALENDAR_ACCENTS: Partial<
  Record<string, GrandTourCalendarAccent>
> = {
  IT: {
    key: "italy",
    label: "Grand Tour italien",
    color: "#F0A1BB",
  },
  FR: {
    key: "france",
    label: "Grand Tour français",
    color: "#F2C94C",
  },
  ES: {
    key: "spain",
    label: "Grand Tour espagnol",
    color: "#E05252",
  },
};

export function getGrandTourCalendarAccent(
  edition: Pick<RaceCalendarEdition, "countryCode" | "isGrandTour">,
): GrandTourCalendarAccent | null {
  if (!edition.isGrandTour) return null;

  return GRAND_TOUR_CALENDAR_ACCENTS[edition.countryCode.toUpperCase()] ?? null;
}

export type RaceImportance = "grand_tour" | "monument";

export function getRaceImportance(
  edition: Pick<RaceCalendarEdition, "isGrandTour" | "isMonument">,
): RaceImportance | null {
  if (edition.isGrandTour) return "grand_tour";
  if (edition.isMonument) return "monument";
  return null;
}

export function getCalendarRaceDisplayName(
  edition: Pick<RaceCalendarEdition, "name" | "isGrandTour">,
) {
  if (!edition.isGrandTour || /^grand tour\s*:/iu.test(edition.name)) {
    return edition.name;
  }

  return `Grand Tour : ${edition.name}`;
}

/** Compact cards fall back to the edition name when the catalogue abbreviation is obsolete. */
export function getCalendarRaceShortName(
  gameYear: number,
  race: { name: string; short_name: string | null; competition_type: RaceCompetitionType },
  editionName: string,
): string | null {
  return gameYear >= 7 && race.competition_type === "standard" && editionName !== race.name
    ? null
    : race.short_name;
}

export type SeasonCalendarDay = {
  id: string;
  dayNumber: number;
  calendarDate: string;
  label: string | null;
};

export type SeasonCalendarEvent = {
  id: string;
  dayNumber: number;
  eventType:
    | "season_opening"
    | "midseason_break"
    | "sponsor_renewal"
    | "national_time_trial_championships"
    | "national_road_championships"
    | "continental_championships"
    | "world_championships"
    | "nations_cup";
  title: string;
  description: string | null;
  href: string | null;
  currentTeamInternationalRiderCount?: number;
};

export function consolidateNationalChampionshipEvents(
  events: readonly SeasonCalendarEvent[],
): SeasonCalendarEvent[] {
  const nationalEvents = events.filter(
    (event) =>
      event.eventType === "national_time_trial_championships" ||
      event.eventType === "national_road_championships",
  );
  if (nationalEvents.length === 0) return [...events];

  const firstEvent = [...nationalEvents].sort(
    (left, right) =>
      left.dayNumber - right.dayNumber || left.id.localeCompare(right.id),
  )[0]!;
  const consolidatedEvent = {
    ...firstEvent,
    dayNumber: Math.min(...nationalEvents.map((event) => event.dayNumber)),
    eventType: "national_time_trial_championships",
    title: "Championnats nationaux",
    description:
      "Une seule grille regroupe le CN contre-la-montre à 14 h et le CN en ligne à 18 h pour tous les coureurs de l’effectif.",
    href: "/jeu/championnats-nationaux",
  } satisfies SeasonCalendarEvent;
  return [
    ...events.filter(
      (event) =>
        event.eventType !== "national_time_trial_championships" &&
        event.eventType !== "national_road_championships",
    ),
    consolidatedEvent,
  ].sort(
    (left, right) =>
      left.dayNumber - right.dayNumber || left.title.localeCompare(right.title),
  );
}

export type SeasonRaceCalendar = {
  seasonId: string;
  seasonName: string;
  gameYear: number;
  startsOn: string;
  endsOn: string;
  currentDayNumber: number;
  /** Current-day condition for official simulation inputs, requested by the race engine only. */
  currentRaceFormByRiderId?: Record<string, { form: number; updatedAt: string }>;
  days: SeasonCalendarDay[];
  events: SeasonCalendarEvent[];
  editions: RaceCalendarEdition[];
};

export type WeekRaceSegment = {
  edition: RaceCalendarEdition;
  stages: RaceCalendarStage[];
  startHalfDayIndex: number;
  endHalfDayIndex: number;
  startDay: number;
  endDay: number;
  startsBeforeWeek: boolean;
  continuesAfterWeek: boolean;
  lane: number;
};

export type CalendarWeek = {
  weekNumber: number;
  startDay: number;
  endDay: number;
  startHalfDayIndex: number;
  endHalfDayIndex: number;
  segments: WeekRaceSegment[];
  laneCount: number;
};

export const RACE_CATEGORY_STYLE: Record<
  RaceCategoryCode,
  {
    label: string;
    shortLabel: string;
    background: string;
    foreground: string;
    border: string;
  }
> = {
  elite: {
    label: "Elite",
    shortLabel: "ELI",
    background: "#2457C5",
    foreground: "#FFFFFF",
    border: "#163B91",
  },
  world: {
    label: "Mondial",
    shortLabel: "MON",
    background: "#A94735",
    foreground: "#FFFFFF",
    border: "#7A2F23",
  },
  continental: {
    label: "Continental",
    shortLabel: "CON",
    background: "#2F7D4B",
    foreground: "#FFFFFF",
    border: "#1F5934",
  },
  national: {
    label: "National",
    shortLabel: "NAT",
    background: "#F2C94C",
    foreground: "#17261E",
    border: "#B99525",
  },
  regional: {
    label: "Régional",
    shortLabel: "RÉG",
    background: "#D7DADD",
    foreground: "#293138",
    border: "#8B9298",
  },
  local: {
    label: "Local",
    shortLabel: "LOC",
    background: "#FFFFFF",
    foreground: "#24332D",
    border: "#B9C8C1",
  },
};

export const RACE_PROFILE_LABELS: Record<RaceProfileType, string> = {
  flat: "Plaine",
  // `sprint` remains a legacy storage alias so historical simulations keep
  // their original input. Product-facing course profiles are consolidated
  // under the single "Plaine" label.
  sprint: "Plaine",
  hilly: "Vallonné",
  mountain: "Montagne",
  cobbles: "Pavés",
  time_trial: "Contre-la-montre",
  mixed: "Mixte",
};

export function getRaceProfileLabel(stage: {
  profileType: RaceProfileType;
  profileVariant?: RaceProfileVariant | null;
}) {
  if (
    stage.profileVariant === "selective_cobbles" &&
    (stage.profileType === "hilly" || stage.profileType === "cobbles")
  ) {
    return "Pavés";
  }
  if (stage.profileVariant === "flat_hilly" && stage.profileType === "flat") {
    return "Plaine / Vallonné";
  }
  if (
    stage.profileVariant === "hilly_cobbles" &&
    (stage.profileType === "hilly" || stage.profileType === "cobbles")
  ) {
    return "Pavé / Vallonné";
  }
  return stage.profileType === "cobbles" && stage.profileVariant === "sprint_cobbles"
    ? "Sprint / Pavé"
    : RACE_PROFILE_LABELS[stage.profileType];
}

export function isCalendarRaceProfile(value: string): value is CalendarRaceProfile {
  return CALENDAR_RACE_PROFILES.some((profile) => profile === value);
}

export function getStageCalendarProfiles({ profileType, profileVariant }: RaceCalendarStage): CalendarRaceProfile[] {
  if (profileType === "flat" && profileVariant === "flat_hilly") return ["flat", "hilly"];
  if (profileType === "cobbles" && profileVariant === "sprint_cobbles") return ["flat", "cobbles"];
  if (profileType === "hilly" || profileType === "cobbles") {
    if (profileVariant === "hilly_cobbles") return ["hilly", "cobbles"];
    if (profileVariant === "selective_cobbles") return ["cobbles"];
  }
  return [profileType === "sprint" ? "flat" : profileType];
}

function getEditionCalendarProfiles(edition: RaceCalendarEdition): readonly CalendarRaceProfile[] {
  if (edition.status === "cancelled") return [];
  if (edition.calendarGroup?.filterProfiles) return edition.calendarGroup.filterProfiles;
  const stages = edition.stages.filter((stage) => stage.status !== "cancelled");
  // The Olympic road course has a fixed hybrid itinerary stored as a mixed profile.
  if (isProfessionalNationsCupEdition(edition) && edition.name.startsWith(OLYMPIC_ROAD_LABEL) &&
    stages.some((stage) => stage.profileType === "mixed")) {
    return ["mixed", "flat", "hilly", "mountain", "cobbles"];
  }
  return stages.flatMap(getStageCalendarProfiles);
}

export function matchesCalendarRaceProfile(edition: RaceCalendarEdition, profile: CalendarRaceProfile): boolean {
  return getEditionCalendarProfiles(edition).includes(profile);
}

export function matchesCalendarEventProfile(event: SeasonCalendarEvent, profile: CalendarRaceProfile): boolean {
  switch (event.eventType) {
    case "national_time_trial_championships": return profile === "time_trial";
    case "national_road_championships":
    case "continental_championships":
    case "world_championships":
    case "nations_cup": return false;
    default: return true;
  }
}

export function isRaceCategoryCode(value: string): value is RaceCategoryCode {
  return RACE_CATEGORY_CODES.includes(value as RaceCategoryCode);
}

export function isRaceDaySlot(value: string): value is RaceDaySlot {
  return RACE_DAY_SLOTS.includes(value as RaceDaySlot);
}

export function compareRaceDaySlots(first: RaceDaySlot, second: RaceDaySlot) {
  return RACE_DAY_SLOTS.indexOf(first) - RACE_DAY_SLOTS.indexOf(second);
}

export function getSeasonHalfDayIndex(dayNumber: number, daySlot: RaceDaySlot) {
  return (
    (Math.max(1, Math.trunc(dayNumber)) - 1) * RACE_DAY_SLOTS.length +
    RACE_DAY_SLOTS.indexOf(daySlot)
  );
}

export function getEffectiveSeasonDay({
  startsOn,
  persistedDayNumber,
  parisDate,
  gameYear = 6,
}: {
  startsOn: string;
  persistedDayNumber: number | null;
  parisDate: string;
  gameYear?: number;
}): number {
  const seasonLength = gameSeasonDayCount(gameYear);
  const startTimestamp = Date.parse(`${startsOn}T00:00:00Z`);
  const currentTimestamp = Date.parse(`${parisDate}T00:00:00Z`);

  if (!Number.isFinite(startTimestamp) || !Number.isFinite(currentTimestamp)) {
    return clampSeasonDay(persistedDayNumber ?? 1, seasonLength);
  }

  const elapsedDays = Math.floor(
    (currentTimestamp - startTimestamp) / 86_400_000,
  );
  const calendarDay = clampSeasonDay(elapsedDays + 1, seasonLength);

  return Math.max(calendarDay, clampSeasonDay(persistedDayNumber ?? 1, seasonLength));
}

export function buildCalendarWeeks(
  editions: RaceCalendarEdition[],
  seasonLength = LEGACY_SEASON_DAY_COUNT,
): CalendarWeek[] {
  return Array.from({ length: Math.ceil(seasonLength / 7) }, (_, weekIndex) => {
    const startDay = weekIndex * 7 + 1;
    const endDay = Math.min(startDay + 6, seasonLength);
    const startHalfDayIndex = getSeasonHalfDayIndex(startDay, "early");
    const endHalfDayIndex = getSeasonHalfDayIndex(endDay, "late");
    const rawSegments = editions
      .flatMap((edition) =>
        getEditionHalfDayRuns(edition).map((run) =>
          getEditionWeekSegment(
            edition,
            run,
            startHalfDayIndex,
            endHalfDayIndex,
          ),
        ),
      )
      .filter(
        (segment): segment is Omit<WeekRaceSegment, "lane"> => segment !== null,
      )
      .sort(compareWeekSegments);
    const laneEndHalfDayIndexes: number[] = [];

    const segments = rawSegments.map((segment) => {
      const availableLane = laneEndHalfDayIndexes.findIndex(
        (laneEndHalfDayIndex) =>
          laneEndHalfDayIndex < segment.startHalfDayIndex,
      );
      const lane =
        availableLane === -1 ? laneEndHalfDayIndexes.length : availableLane;

      laneEndHalfDayIndexes[lane] = segment.endHalfDayIndex;

      return {
        ...segment,
        lane,
      };
    });

    return {
      weekNumber: weekIndex + 1,
      startDay,
      endDay,
      startHalfDayIndex,
      endHalfDayIndex,
      segments,
      laneCount: laneEndHalfDayIndexes.length,
    };
  });
}

export function getEditionDayRange(edition: RaceCalendarEdition): {
  startDay: number;
  endDay: number;
} {
  const dayNumbers = edition.stages.map((stage) => stage.dayNumber);

  return {
    startDay: Math.min(...dayNumbers),
    endDay: Math.max(...dayNumbers),
  };
}

export function isRaceEditionPast({
  edition,
  currentDayNumber,
}: {
  edition: RaceCalendarEdition;
  currentDayNumber: number;
}) {
  return getEditionDayRange(edition).endDay < currentDayNumber;
}

export function isUnderfilledRaceRosterCorrectionOpen({
  edition,
  currentDayNumber,
  now = new Date(),
}: {
  edition: RaceCalendarEdition;
  currentDayNumber: number;
  now?: Date;
}) {
  if (
    edition.status === "cancelled" ||
    edition.status === "completed" ||
    edition.status === "in_progress"
  ) {
    return false;
  }

  const firstDepartureStage = [...edition.stages]
    .filter((stage) => stage.status !== "cancelled")
    .sort(
      (left, right) =>
        left.dayNumber - right.dayNumber ||
        left.stageNumber - right.stageNumber,
    )[0];

  if (
    !firstDepartureStage ||
    firstDepartureStage.status === "in_progress" ||
    firstDepartureStage.status === "completed"
  ) {
    return false;
  }

  if (firstDepartureStage.departureAt) {
    const departureTimestamp = Date.parse(firstDepartureStage.departureAt);

    if (Number.isFinite(departureTimestamp)) {
      return now.getTime() < departureTimestamp;
    }
  }

  // Sans heure fiable, on reste volontairement prudent le jour J : une
  // correction ne doit jamais être proposée après un départ déjà donné.
  return firstDepartureStage.dayNumber > currentDayNumber;
}

export function getRegistrationAvailability({
  policy,
  closesAt,
  minimumReputation,
  reputationPoints,
  now = new Date(),
}: {
  policy: RegistrationPolicy;
  closesAt: string | null;
  minimumReputation: number | null;
  reputationPoints: number;
  now?: Date;
}): "open" | "closed" | "criteria_pending" | "reputation_locked" {
  if (policy === "closed") {
    return "closed";
  }

  if (policy === "criteria_pending") {
    return "criteria_pending";
  }

  if (closesAt && Date.parse(closesAt) <= now.getTime()) {
    return "closed";
  }

  if (minimumReputation === null) {
    return "criteria_pending";
  }

  if (reputationPoints < minimumReputation) {
    return "reputation_locked";
  }

  return "open";
}

export function isRaceRegistrationClosed({
  edition,
  currentDayNumber,
  divisionCode,
  now = new Date(),
}: {
  edition: RaceCalendarEdition;
  currentDayNumber: number;
  divisionCode?: string | null;
  now?: Date;
}) {
  if (
    isRaceEditionPast({
      edition,
      currentDayNumber,
    })
  ) {
    return true;
  }

  if (edition.registrationPolicy === "closed") {
    return true;
  }

  const closesAt = getRaceRegistrationDeadline({ edition, divisionCode });

  return Boolean(closesAt && Date.parse(closesAt) <= now.getTime());
}

export function isRaceEditionAvailableToCurrentTeam({
  edition,
  reputationPoints,
  now = new Date(),
}: {
  edition: RaceCalendarEdition;
  reputationPoints: number;
  now?: Date;
}) {
  const registrationStatus = edition.currentTeamRegistration?.status;

  if (registrationStatus === "accepted" || registrationStatus === "pending") {
    return true;
  }

  if (edition.categoryCode === "elite") {
    return true;
  }

  if (registrationStatus === "rejected") {
    return false;
  }

  if (
    registrationStatus === "withdrawn" &&
    !isBeforeRegistrationDeadline(edition.withdrawalClosesAt, now)
  ) {
    return false;
  }

  return (
    getRegistrationAvailability({
      policy: edition.registrationPolicy,
      closesAt: edition.registrationClosesAt,
      minimumReputation: edition.minimumReputation,
      reputationPoints,
      now,
    }) === "open"
  );
}

export function isCurrentTeamRegisteredForRace(edition: RaceCalendarEdition) {
  return (
    edition.currentTeamRegistration?.status === "accepted" &&
    edition.currentTeamRegistration.rosterCount > 0
  );
}

export function isRosterSelectionValid({
  selectedCount,
  minimum,
  maximum,
}: {
  selectedCount: number;
  minimum: number;
  maximum: number;
}) {
  return selectedCount >= minimum && selectedCount <= maximum;
}

export function isBeforeRegistrationDeadline(
  closesAt: string | null,
  now = new Date(),
) {
  return closesAt !== null && Date.parse(closesAt) > now.getTime();
}

function getEditionWeekSegment(
  edition: RaceCalendarEdition,
  run: EditionHalfDayRun,
  weekStartHalfDayIndex: number,
  weekEndHalfDayIndex: number,
): Omit<WeekRaceSegment, "lane"> | null {
  if (
    run.endHalfDayIndex < weekStartHalfDayIndex ||
    run.startHalfDayIndex > weekEndHalfDayIndex
  ) {
    return null;
  }

  const startHalfDayIndex = Math.max(
    run.startHalfDayIndex,
    weekStartHalfDayIndex,
  );
  const endHalfDayIndex = Math.min(run.endHalfDayIndex, weekEndHalfDayIndex);

  return {
    edition,
    stages: run.stages.filter((stage) => {
      const halfDayIndex = getSeasonHalfDayIndex(
        stage.dayNumber,
        stage.daySlot,
      );

      return (
        halfDayIndex >= startHalfDayIndex && halfDayIndex <= endHalfDayIndex
      );
    }),
    startHalfDayIndex,
    endHalfDayIndex,
    startDay: Math.floor(startHalfDayIndex / 2) + 1,
    endDay: Math.floor(endHalfDayIndex / 2) + 1,
    startsBeforeWeek: run.startHalfDayIndex < weekStartHalfDayIndex,
    continuesAfterWeek: run.endHalfDayIndex > weekEndHalfDayIndex,
  };
}

function compareWeekSegments(
  first: Omit<WeekRaceSegment, "lane">,
  second: Omit<WeekRaceSegment, "lane">,
) {
  if (first.startHalfDayIndex !== second.startHalfDayIndex) {
    return first.startHalfDayIndex - second.startHalfDayIndex;
  }

  const firstDuration = first.endHalfDayIndex - first.startHalfDayIndex;
  const secondDuration = second.endHalfDayIndex - second.startHalfDayIndex;

  if (firstDuration !== secondDuration) {
    return secondDuration - firstDuration;
  }

  return first.edition.prestigeRank - second.edition.prestigeRank;
}

type EditionHalfDayRun = {
  stages: RaceCalendarStage[];
  startHalfDayIndex: number;
  endHalfDayIndex: number;
};

function getEditionHalfDayRuns(
  edition: RaceCalendarEdition,
): EditionHalfDayRun[] {
  const orderedStages = [...edition.stages].sort(
    (first, second) =>
      getSeasonHalfDayIndex(first.dayNumber, first.daySlot) -
        getSeasonHalfDayIndex(second.dayNumber, second.daySlot) ||
      first.stageNumber - second.stageNumber,
  );
  const runs: EditionHalfDayRun[] = [];

  for (const stage of orderedStages) {
    const halfDayIndex = getSeasonHalfDayIndex(stage.dayNumber, stage.daySlot);
    const currentRun = runs.at(-1);

    if (!currentRun || halfDayIndex !== currentRun.endHalfDayIndex + 1) {
      runs.push({
        stages: [stage],
        startHalfDayIndex: halfDayIndex,
        endHalfDayIndex: halfDayIndex,
      });
      continue;
    }

    currentRun.stages.push(stage);
    currentRun.endHalfDayIndex = halfDayIndex;
  }

  return runs;
}

function clampSeasonDay(dayNumber: number, seasonLength: number) {
  return Math.min(seasonLength, Math.max(1, Math.trunc(dayNumber)));
}
