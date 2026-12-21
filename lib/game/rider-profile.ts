export type RiderRatingKey =
  | "mountain"
  | "hills"
  | "recovery"
  | "endurance"
  | "resistance"
  | "breakaway"
  | "downhill"
  | "acceleration"
  | "sprint"
  | "flat"
  | "cobbles"
  | "prologue"
  | "timeTrial";

export type RiderRatings = Record<RiderRatingKey, number>;
export type RiderRatingImportance = "primary" | "secondary";

export const RIDER_PRIMARY_RATING_KEYS = [
  "mountain",
  "hills",
  "flat",
  "timeTrial",
  "cobbles",
  "sprint",
] as const satisfies ReadonlyArray<RiderRatingKey>;

export const RIDER_SECONDARY_RATING_KEYS = [
  "acceleration",
  "downhill",
  "endurance",
  "resistance",
  "recovery",
  "breakaway",
  "prologue",
] as const satisfies ReadonlyArray<RiderRatingKey>;

export function getRiderRatingImportance(
  key: RiderRatingKey,
): RiderRatingImportance {
  return RIDER_PRIMARY_RATING_KEYS.some((primaryKey) => primaryKey === key)
    ? "primary"
    : "secondary";
}

export function isSeasonPartOfRiderHistory(status: string): boolean {
  return status === "active" || status === "completed";
}

export function resolvePublicTeamName({
  seasonDisplayName,
  amateurName,
  internalName,
}: {
  seasonDisplayName?: string | null;
  amateurName?: string | null;
  internalName?: string | null;
}): string {
  for (const candidate of [seasonDisplayName, amateurName, internalName]) {
    const publicName = normalizePublicTeamName(candidate);

    if (publicName) {
      return publicName;
    }
  }

  return "Équipe inconnue";
}

function normalizePublicTeamName(value?: string | null): string | null {
  const normalized = value?.trim();

  if (!normalized || /^initial_team_[a-f0-9]+$/i.test(normalized)) {
    return null;
  }

  return normalized.replace(/\s+\u00b7\s+[a-f0-9]{4}$/i, "").trim();
}

export type RiderSpecialtyProfile =
  | "Grimpeur"
  | "Puncheur"
  | "Coureur de tour"
  | "Rouleur"
  | "Sprinteur"
  | "Coureur de pavés"
  | "Baroudeur";

export type RiderSportingProfile =
  | RiderSpecialtyProfile
  | `${RiderSpecialtyProfile} / ${RiderSpecialtyProfile}`
  | "Coureur équilibré";

export const RIDER_RATING_AXES: ReadonlyArray<{
  key: RiderRatingKey;
  shortLabel: string;
  shortLabelEn: string;
  label: string;
  labelEn: string;
  importance: RiderRatingImportance;
}> = [
  { key: "mountain", shortLabel: "MON", shortLabelEn: "MO", label: "Montagne", labelEn: "Mountain", importance: "primary" },
  { key: "hills", shortLabel: "VAL", shortLabelEn: "HIL", label: "Vallon", labelEn: "Hills", importance: "primary" },
  { key: "recovery", shortLabel: "REC", shortLabelEn: "REC", label: "Récupération", labelEn: "Recovery", importance: "secondary" },
  { key: "endurance", shortLabel: "END", shortLabelEn: "STA", label: "Endurance", labelEn: "Stamina", importance: "secondary" },
  { key: "resistance", shortLabel: "RES", shortLabelEn: "RES", label: "Résistance", labelEn: "Resistance", importance: "secondary" },
  { key: "breakaway", shortLabel: "BAR", shortLabelEn: "FTR", label: "Baroudeur", labelEn: "Fighter", importance: "secondary" },
  { key: "downhill", shortLabel: "DES", shortLabelEn: "DH", label: "Descente", labelEn: "Downhill", importance: "secondary" },
  { key: "acceleration", shortLabel: "ACC", shortLabelEn: "ACC", label: "Accélération", labelEn: "Acceleration", importance: "secondary" },
  { key: "sprint", shortLabel: "SPR", shortLabelEn: "SP", label: "Sprint", labelEn: "Sprint", importance: "primary" },
  { key: "flat", shortLabel: "PLA", shortLabelEn: "FL", label: "Plaine", labelEn: "Flat", importance: "primary" },
  { key: "cobbles", shortLabel: "PAV", shortLabelEn: "COB", label: "Pavés", labelEn: "Cobblestones", importance: "primary" },
  { key: "prologue", shortLabel: "PRO", shortLabelEn: "PRL", label: "Prologue", labelEn: "Prologue", importance: "secondary" },
  { key: "timeTrial", shortLabel: "CLM", shortLabelEn: "TT", label: "Contre-la-montre", labelEn: "Time Trial", importance: "primary" },
] as const;

export type RadarPoint = {
  x: number;
  y: number;
};

export function createRadarPoints({
  values,
  center,
  radius,
}: {
  values: readonly number[];
  center: number;
  radius: number;
}): RadarPoint[] {
  if (values.length < 3) {
    return [];
  }

  return values.map((value, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / values.length;
    const normalizedValue = clamp(value, 0, 100) / 100;

    return {
      x: center + Math.cos(angle) * radius * normalizedValue,
      y: center + Math.sin(angle) * radius * normalizedValue,
    };
  });
}

export function serializeRadarPoints(points: readonly RadarPoint[]): string {
  return points
    .map((point) => `${round(point.x)},${round(point.y)}`)
    .join(" ");
}

export function getRiderSportingProfile(
  ratings: RiderRatings
): RiderSportingProfile {
  return getRiderSportingSpecialties(ratings).label;
}

export function getRiderSportingSpecialties(ratings: RiderRatings): {
  primary: RiderSpecialtyProfile | null;
  secondary: RiderSpecialtyProfile | null;
  label: RiderSportingProfile;
} {
  const isTourRider =
    ratings.mountain >= RIDER_PROFILE_MINIMUM_RATING &&
    ratings.timeTrial >= RIDER_PROFILE_MINIMUM_RATING;
  const tourRiderScore = (ratings.mountain + ratings.timeTrial) / 2;

  const profiles = [
    {
      label: "Coureur de tour",
      qualifies: isTourRider,
      score: tourRiderScore,
    },
    {
      label: "Grimpeur",
      // A mixed tour score must not hide a much stronger individual specialty.
      qualifies:
        ratings.mountain >= RIDER_PROFILE_MINIMUM_RATING &&
        (!isTourRider ||
          ratings.mountain - tourRiderScore > RIDER_PROFILE_HYBRID_MAX_GAP),
      score: ratings.mountain,
    },
    {
      label: "Rouleur",
      qualifies:
        ratings.timeTrial >= RIDER_PROFILE_MINIMUM_RATING &&
        (!isTourRider ||
          ratings.timeTrial - tourRiderScore > RIDER_PROFILE_HYBRID_MAX_GAP),
      score: ratings.timeTrial,
    },
    {
      label: "Puncheur",
      qualifies: ratings.hills >= RIDER_PROFILE_MINIMUM_RATING,
      score: ratings.hills,
    },
    {
      label: "Sprinteur",
      qualifies: ratings.sprint >= RIDER_PROFILE_MINIMUM_RATING,
      score: ratings.sprint,
    },
    {
      label: "Coureur de pavés",
      qualifies: ratings.cobbles >= RIDER_PROFILE_MINIMUM_RATING,
      score: ratings.cobbles,
    },
    {
      label: "Baroudeur",
      qualifies: ratings.breakaway >= RIDER_PROFILE_MINIMUM_RATING,
      score: ratings.breakaway,
    },
  ] satisfies Array<{
    label: RiderSpecialtyProfile;
    qualifies: boolean;
    score: number;
  }>;

  const qualifiedProfiles = profiles
    .filter((profile) => profile.qualifies)
    .sort((left, right) => right.score - left.score);

  const primaryProfile = qualifiedProfiles[0];

  if (!primaryProfile) {
    return { primary: null, secondary: null, label: "Coureur équilibré" };
  }

  const secondaryProfile = qualifiedProfiles[1];

  if (
    !secondaryProfile ||
    primaryProfile.score - secondaryProfile.score >
      RIDER_PROFILE_HYBRID_MAX_GAP
  ) {
    return { primary: primaryProfile.label, secondary: null, label: primaryProfile.label };
  }

  return {
    primary: primaryProfile.label,
    secondary: secondaryProfile.label,
    label: `${primaryProfile.label} / ${secondaryProfile.label}`,
  };
}

const RIDER_PROFILE_MINIMUM_RATING = 62;
const RIDER_PROFILE_HYBRID_MAX_GAP = 4;

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}
