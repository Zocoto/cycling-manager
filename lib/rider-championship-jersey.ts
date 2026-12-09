import type { NationalJerseyDraft } from "@/lib/game/national-jersey-preview";
import {
  createContinentalChampionRiderJersey,
  createNationalChampionRiderJersey,
  createQuadrennialChampionRiderJersey,
  createWorldChampionRiderJersey,
  type ContinentalChampionshipCode,
  type RiderJerseyAppearance,
} from "@/lib/rider-jersey";

type DisciplineTitle = { championshipType: "road" | "time_trial" };

/** Resolve only already-validated active titles; no fetching inside an avatar. */
export function resolveRiderChampionshipJersey({
  fallbackJersey,
  nationalTitle,
  continentalTitle,
  worldTitle,
  quadrennialTitle,
}: {
  fallbackJersey: RiderJerseyAppearance;
  nationalTitle?: (DisciplineTitle & {
    countryCode: string;
    nationalDesign?: NationalJerseyDraft;
  }) | null;
  continentalTitle?: (DisciplineTitle & { continentCode: ContinentalChampionshipCode }) | null;
  worldTitle?: DisciplineTitle | null;
  quadrennialTitle?: DisciplineTitle | null;
}): RiderJerseyAppearance {
  if (quadrennialTitle) return createQuadrennialChampionRiderJersey(quadrennialTitle);
  if (worldTitle) return createWorldChampionRiderJersey(worldTitle);
  if (continentalTitle) return createContinentalChampionRiderJersey(continentalTitle);
  if (nationalTitle) return createNationalChampionRiderJersey(nationalTitle);
  return fallbackJersey;
}
