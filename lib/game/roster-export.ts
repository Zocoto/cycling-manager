import type { GameExportData } from "@/lib/game/game-export";
import { RIDER_PERSONALITIES } from "@/lib/game/rider-personalities";
import {
  getRiderSportingProfile,
  RIDER_PRIMARY_RATING_KEYS,
  RIDER_RATING_AXES,
  RIDER_SECONDARY_RATING_KEYS,
  type RiderRatingKey,
  type RiderRatings,
} from "@/lib/game/rider-profile";
import { getSpecialAbilityDefinition } from "@/lib/game/special-abilities";
import { getSquadStatusLabel, type SquadStatus } from "@/lib/game/squad-status";
import { getIntlLocale, type AppLocale } from "@/lib/i18n/config";
import { translateUiText } from "@/lib/i18n/ui-translations";
import type { ActiveChampionshipTitlesForRiders } from "@/services/rider-championship-titles";
import type { TeamHealthRider } from "@/services/team-health";

type RosterExportRider = {
  id: string;
  firstName: string;
  lastName: string;
  countryCode: string;
  countryName: string;
  age: number;
  potentialStars: number;
  average: number;
  ratings: RiderRatings;
  squadStatus: SquadStatus | null;
  protectedLeaderId: string | null;
};

type RosterExportCondition = Pick<
  TeamHealthRider,
  | "form" | "fatigue" | "morale" | "heightCm" | "weightKg" | "baselineWeightKg"
  | "personalityKey" | "abilityCodes" | "seasonRaceDays"
> & {
  injury: { label: string; expectedRecoveryAt: string } | null;
  formCamp: { label: string } | null;
};

const axesByKey = new Map(RIDER_RATING_AXES.map((axis) => [axis.key, axis]));
const ratingKeys = [...RIDER_PRIMARY_RATING_KEYS, ...RIDER_SECONDARY_RATING_KEYS];

export function createRosterExport({
  locale,
  teamName,
  gameYear,
  dayNumber,
  riders,
  conditions,
  equipmentBonuses,
  championships,
}: {
  locale: AppLocale;
  teamName: string;
  gameYear: number | null;
  dayNumber: number | null;
  riders: readonly RosterExportRider[];
  conditions: ReadonlyMap<string, RosterExportCondition>;
  equipmentBonuses: ReadonlyMap<string, Partial<Record<RiderRatingKey, number>>>;
  championships?: ActiveChampionshipTitlesForRiders;
}): GameExportData {
  const english = locale === "en";
  const title = english ? "Squad" : "Effectif";
  const gameLabel = (label: string) => english ? translateUiText(label) : label;
  const riderNames = new Map(riders.map((rider) => [rider.id, `${rider.firstName} ${rider.lastName}`]));
  const regions = new Intl.DisplayNames(getIntlLocale(locale), { type: "region", fallback: "none" });
  const recoveryDate = new Intl.DateTimeFormat(getIntlLocale(locale), {
    dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris",
  });
  const seasonLabel = gameYear === null
    ? null
    : english ? `Season ${gameYear}` : `Saison ${gameYear}`;
  const dayLabel = dayNumber === null ? null : `${english ? "D" : "J"}${dayNumber}`;

  const columns = [
    ...(english
      ? ["First name", "Last name", "Nationality", "Country code", "Age", "Potential (stars)", "Rider type", "Squad role", "Protected leader", "Overall rating"]
      : ["Prénom", "Nom", "Nationalité", "Code pays", "Âge", "Potentiel (étoiles)", "Profil", "Rôle dans l’équipe", "Leader protégé", "Note moyenne"]),
    ...ratingKeys.map((key) => {
      const axis = axesByKey.get(key)!;
      return english ? `${axis.labelEn} (${axis.shortLabelEn})` : `${axis.label} (${axis.shortLabel})`;
    }),
    ...(english
      ? ["Form", "Fatigue", "Morale", "Height (cm)", "Weight (kg)", "Natural weight (kg)", "Race days", "Personality", "Special abilities", "Equipment bonuses", "Active champion’s jerseys", "Injury", "Expected return (Paris time)", "Form camp", "Season", "Day", "Rider ID"]
      : ["Forme", "Fatigue", "Moral", "Taille (cm)", "Poids (kg)", "Poids naturel (kg)", "Jours de course", "Caractère", "Capacités spéciales", "Bonus d’équipement", "Maillots de champion en cours", "Blessure", "Retour prévu (heure de Paris)", "Stage de forme", "Saison", "Jour", "Identifiant coureur"]),
  ];

  function championJerseys(riderId: string) {
    const active: Array<[string, string | undefined]> = [
      ["National", championships?.national.get(riderId)?.championshipType],
      ["Continental", championships?.continental.get(riderId)?.championshipType],
      [english ? "World" : "Mondial", championships?.world.get(riderId)?.championshipType],
      [english ? "Games" : "Jeux", championships?.quadrennial.get(riderId)?.championshipType],
    ];
    return active.flatMap(([label, discipline]) => discipline
      ? [`${label} · ${discipline.endsWith("time_trial") ? (english ? "Time trial" : "Contre-la-montre") : (english ? "Road" : "Route")}`]
      : []).join(", ") || null;
  }

  const rows = riders.map((rider) => {
    const condition = conditions.get(rider.id);
    const countryCode = rider.countryCode.toUpperCase();
    const country = /^[A-Z]{2}$/.test(countryCode) && countryCode !== "XX"
      ? regions.of(countryCode) ?? rider.countryName
      : rider.countryName;
    const bonuses = equipmentBonuses.get(rider.id);
    const bonusesLabel = ratingKeys.flatMap((key) => {
      const bonus = bonuses?.[key];
      if (!bonus) return [];
      const axis = axesByKey.get(key)!;
      return [`${english ? axis.shortLabelEn : axis.shortLabel} ${bonus > 0 ? "+" : ""}${bonus}`];
    }).join(", ");
    const abilitiesLabel = condition?.abilityCodes
      ?.map((code) => gameLabel(getSpecialAbilityDefinition(code)?.name ?? code))
      .sort((left, right) => left.localeCompare(right, locale))
      .join(", ");
    const returnAt = condition?.injury?.expectedRecoveryAt;
    const returnTimestamp = returnAt ? Date.parse(returnAt) : Number.NaN;

    return [
      rider.firstName,
      rider.lastName,
      country,
      countryCode,
      rider.age,
      rider.potentialStars,
      gameLabel(getRiderSportingProfile(rider.ratings)),
      rider.squadStatus ? gameLabel(getSquadStatusLabel(rider.squadStatus)) : null,
      rider.protectedLeaderId ? riderNames.get(rider.protectedLeaderId) ?? null : null,
      rider.average,
      ...ratingKeys.map((key) => rider.ratings[key]),
      condition?.form ?? null,
      condition?.fatigue ?? null,
      condition?.morale ?? null,
      condition?.heightCm ?? null,
      condition?.weightKg ?? null,
      condition?.baselineWeightKg ?? null,
      condition?.seasonRaceDays ?? null,
      condition?.personalityKey ? gameLabel(RIDER_PERSONALITIES[condition.personalityKey].label) : null,
      abilitiesLabel || null,
      bonusesLabel || null,
      championJerseys(rider.id),
      condition?.injury ? gameLabel(condition.injury.label) : null,
      Number.isFinite(returnTimestamp) ? recoveryDate.format(returnTimestamp) : null,
      condition?.formCamp ? gameLabel(condition.formCamp.label) : null,
      gameYear,
      dayNumber,
      rider.id,
    ];
  });

  return {
    title: [title, teamName, seasonLabel, dayLabel].filter(Boolean).join(" · "),
    filename: [english ? "squad" : "effectif", gameYear === null ? null : `s${gameYear}`, dayLabel?.toLowerCase()].filter(Boolean).join("-"),
    sheets: [{ name: title, columns, rows, repeatColumns: 2 }],
  };
}
