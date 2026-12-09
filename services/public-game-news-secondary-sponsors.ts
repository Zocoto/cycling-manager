import "server-only";

import type {
  SecondarySponsorIdentity,
  SecondarySponsorLogoPlacement,
  SecondarySponsorLogoVariant,
} from "@/lib/game/secondary-sponsor";
import { getSecondarySponsorLibraryBrand } from "@/lib/game/secondary-sponsor-library";
import { getSecondarySponsorLogoBackgroundColor } from "@/lib/game/secondary-sponsor-logo-backgrounds";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;
type TeamSeason = { team_id: string; season_id: string };
type ContractRow = TeamSeason & {
  secondary_sponsor_id: string;
  status: "active" | "completed" | "terminated" | "planned";
  signed_at: string;
  activated_at: string | null;
  completed_at: string | null;
  logo_x_percent: number | string;
  logo_y_percent: number | string;
  logo_scale: number | string;
  logo_rotation_degrees: number | string;
  logo_color_mode: SecondarySponsorLogoPlacement["colorMode"] | null;
};
type CatalogRow = {
  id: string;
  catalog_key: string | null;
  country_id: string;
  name: string;
  prestige: number;
  primary_color: string;
  accent_color: string;
  logo_variant: SecondarySponsorLogoVariant;
};
type CountryRow = { id: string; name: string; iso_alpha2: string };

export type PublicGameNewsSecondarySponsor = {
  secondarySponsor: SecondarySponsorIdentity;
  secondaryLogoPlacement: SecondarySponsorLogoPlacement;
};

export function publicGameNewsTeamSeasonKey(teamId: string, seasonId: string): string {
  return `${teamId}:${seasonId}`;
}

/** Batch metadata for the exact team/season pairs; archived issues never borrow today's sponsor. */
export async function loadPublicGameNewsSecondarySponsors(
  admin: AdminClient,
  { teamSeasons, at = new Date().toISOString() }: {
    teamSeasons: readonly TeamSeason[];
    at?: string;
  },
): Promise<Map<string, PublicGameNewsSecondarySponsor>> {
  const pairs = teamSeasons.filter(row => row.team_id && row.season_id);
  const cutoff = Date.parse(at);
  if (pairs.length === 0 || !Number.isFinite(cutoff)) return new Map();
  const pairKeys = new Set(pairs.map(row => publicGameNewsTeamSeasonKey(row.team_id, row.season_id)));
  const { data: contracts, error: contractError } = await admin
    .from("secondary_sponsor_contracts")
    .select("team_id, season_id, secondary_sponsor_id, status, signed_at, activated_at, completed_at, logo_x_percent, logo_y_percent, logo_scale, logo_rotation_degrees, logo_color_mode")
    .in("team_id", [...new Set(pairs.map(row => row.team_id))])
    .in("season_id", [...new Set(pairs.map(row => row.season_id))])
    .in("status", ["active", "completed", "terminated"])
    .lte("signed_at", new Date(cutoff).toISOString())
    .returns<ContractRow[]>();
  if (contractError) throw new Error(`Gazette secondary sponsor contracts lookup failed: ${contractError.message}`);

  const eligible = (contracts ?? []).filter(contract => {
    if (!pairKeys.has(publicGameNewsTeamSeasonKey(contract.team_id, contract.season_id)) || contract.status === "planned") return false;
    const signedAt = Date.parse(contract.signed_at);
    const activatedAt = Date.parse(contract.activated_at ?? contract.signed_at);
    if (!Number.isFinite(signedAt) || !Number.isFinite(activatedAt) || signedAt > cutoff || activatedAt > cutoff) return false;
    // A completed season remains valid in its archives. An early termination only removes
    // the logo from issues published after that termination, never from earlier issues.
    return contract.status !== "terminated" || Boolean(contract.completed_at && Date.parse(contract.completed_at) > cutoff);
  });
  if (eligible.length === 0) return new Map();

  const { data: catalogs, error: catalogError } = await admin
    .from("secondary_sponsor_catalog")
    .select("id, catalog_key, country_id, name, prestige, primary_color, accent_color, logo_variant")
    .in("id", [...new Set(eligible.map(contract => contract.secondary_sponsor_id))])
    .returns<CatalogRow[]>();
  if (catalogError) throw new Error(`Gazette secondary sponsor catalog lookup failed: ${catalogError.message}`);
  if (!catalogs?.length) return new Map();

  const { data: countries, error: countryError } = await admin
    .from("countries")
    .select("id, name, iso_alpha2")
    .in("id", [...new Set(catalogs.map(catalog => catalog.country_id))])
    .returns<CountryRow[]>();
  if (countryError) throw new Error(`Gazette secondary sponsor country lookup failed: ${countryError.message}`);
  const catalogById = new Map(catalogs.map(catalog => [catalog.id, catalog]));
  const countryById = new Map((countries ?? []).map(country => [country.id, country]));
  const result = new Map<string, PublicGameNewsSecondarySponsor>();
  for (const contract of eligible) {
    const catalog = catalogById.get(contract.secondary_sponsor_id);
    const country = catalog ? countryById.get(catalog.country_id) : null;
    if (!catalog || !country) continue;
    const libraryBrand = getSecondarySponsorLibraryBrand(catalog.catalog_key);
    const matchingBrand = libraryBrand?.name === catalog.name &&
      libraryBrand.countryCode === country.iso_alpha2.trim().toUpperCase() ? libraryBrand : null;
    result.set(publicGameNewsTeamSeasonKey(contract.team_id, contract.season_id), {
      secondarySponsor: {
        id: catalog.id,
        name: catalog.name,
        countryCode: country.iso_alpha2,
        countryName: country.name,
        prestige: catalog.prestige <= 1 ? 1 : catalog.prestige === 2 ? 2 : catalog.prestige === 3 ? 3 : catalog.prestige === 4 ? 4 : 5,
        primaryColor: catalog.primary_color,
        accentColor: catalog.accent_color,
        logoVariant: catalog.logo_variant,
        ...(matchingBrand ? {
          logoPath: matchingBrand.logoPath,
          sector: matchingBrand.sector,
          logoBackgroundColor: getSecondarySponsorLogoBackgroundColor(matchingBrand.logoPath),
        } : {}),
      },
      secondaryLogoPlacement: {
        xPercent: Number(contract.logo_x_percent),
        yPercent: Number(contract.logo_y_percent),
        scale: Number(contract.logo_scale),
        rotationDegrees: Number(contract.logo_rotation_degrees),
        colorMode: contract.logo_color_mode ?? "original",
      },
    });
  }
  return result;
}
