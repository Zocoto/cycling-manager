import type { RiderRatingKey } from "@/lib/game/rider-profile";
import type { RiderJerseyAppearance } from "@/lib/rider-jersey";
import type {
  ScoutedNumericValue,
  ScoutedPotentialValue,
} from "@/lib/game/transfer-scouting";

export type RiderQuickPreview = {
  id: string;
  name: string;
  age: number | null;
  potentialSteps: number | null;
  scoutedPotential: ScoutedPotentialValue | null;
  country: {
    name: string;
    code: string;
  };
  team: {
    id: string;
    name: string;
  } | null;
  ratings: Record<RiderRatingKey, ScoutedNumericValue> | null;
  equipmentRatingBonuses: Partial<Record<RiderRatingKey, number>>;
  ratingVisibility: "exact" | "scouted" | "unavailable";
  /** Active distinctive jersey; omitted in older cached preview responses. */
  championshipJersey?: RiderJerseyAppearance | null;
};

export function getRiderIdFromProfileHref(href: string): string | null {
  const pathname = href.split(/[?#]/, 1)[0].replace(/\/+$/, "");
  const match = pathname.match(/^\/jeu\/coureurs\/([^/]+)$/);

  if (!match) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}
