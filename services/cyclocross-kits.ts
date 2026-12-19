import "server-only";

import { SPONSORS } from "@/data/sponsors";
import { DEFAULT_AMATEUR_JERSEY, isAmateurJerseyPattern, normalizeHexColor } from "@/lib/amateur-team";
import type { CxKit, CxPilotData } from "@/lib/game/cyclocross-types";
import { compactDataCache } from "@/lib/performance/compact-data-cache";
import { createSponsoredRiderJersey } from "@/lib/rider-jersey";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadPublicGameNewsSecondarySponsors, publicGameNewsTeamSeasonKey } from "@/services/public-game-news-secondary-sponsors";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
type Contract = {
  team_id: string;
  selected_jersey_id: string | null;
  sponsor: { catalog_key: string } | null;
};
type Amateur = {
  id: string;
  amateur_jersey_pattern: string;
  amateur_jersey_primary_color: string | null;
  amateur_jersey_secondary_color: string | null;
  amateur_jersey_accent_color: string | null;
};

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

async function teamKits(admin: Admin, teamIds: string[]): Promise<Record<string, CxKit>> {
  const contracts = await admin.from("team_sponsor_contracts")
    .select("team_id, selected_jersey_id, sponsor:sponsors!team_sponsor_contracts_sponsor_id_fkey(catalog_key)")
    .in("team_id", teamIds).eq("role", "principal").eq("status", "active")
    .order("created_at", { ascending: false }).returns<Contract[]>();
  if (contracts.error) throw contracts.error;

  const kits: Record<string, CxKit> = {};
  for (const id of teamIds) {
    const current = contracts.data?.find(row => row.team_id === id);
    const sponsor = SPONSORS.find(item => item.id === current?.sponsor?.catalog_key);
    const selected = sponsor?.jerseys.find(item => item.id === current?.selected_jersey_id) ?? sponsor?.jerseys[0];
    if (!sponsor || !selected) continue;
    const { pattern } = createSponsoredRiderJersey({ colors: sponsor.colors, style: selected.style });
    kits[id] = {
      primaryColor: sponsor.colors.primary,
      secondaryColor: sponsor.colors.secondary,
      accentColor: sponsor.colors.accent,
      pattern: isAmateurJerseyPattern(pattern) ? pattern : DEFAULT_AMATEUR_JERSEY.pattern,
      imagePath: selected.imagePath, logoPath: sponsor.logoPath, sponsorName: sponsor.name,
    };
  }

  const missing = teamIds.filter(id => !kits[id]);
  if (!missing.length) return kits;
  const amateur = await admin.from("teams")
    .select("id, amateur_jersey_pattern, amateur_jersey_primary_color, amateur_jersey_secondary_color, amateur_jersey_accent_color")
    .in("id", missing).returns<Amateur[]>();
  if (amateur.error) return kits;
  for (const row of amateur.data ?? []) {
    if (!missing.includes(row.id)) continue;
    kits[row.id] = {
      pattern: isAmateurJerseyPattern(row.amateur_jersey_pattern) ? row.amateur_jersey_pattern : DEFAULT_AMATEUR_JERSEY.pattern,
      primaryColor: normalizeHexColor(row.amateur_jersey_primary_color ?? "") ?? DEFAULT_AMATEUR_JERSEY.primaryColor,
      secondaryColor: normalizeHexColor(row.amateur_jersey_secondary_color ?? "") ?? DEFAULT_AMATEUR_JERSEY.secondaryColor,
      accentColor: normalizeHexColor(row.amateur_jersey_accent_color ?? "") ?? DEFAULT_AMATEUR_JERSEY.accentColor,
    };
  }
  return kits;
}

// Only public appearance data goes into this shared cache. The pilot session
// (riders, orders and race clock) is always read separately.
const cachedKits = compactDataCache(async (seasonId: string | null, teamIds: string[]) => {
  const admin = createSupabaseAdminClient();
  const [kits, partners] = await Promise.all([
    teamKits(admin, teamIds),
    seasonId ? loadPublicGameNewsSecondarySponsors(admin, {
      teamSeasons: teamIds.map(team_id => ({ team_id, season_id: seasonId })),
    }).catch(() => null) : null,
  ]);
  if (seasonId && partners) {
    for (const [id, kit] of Object.entries(kits)) {
      const partner = partners.get(publicGameNewsTeamSeasonKey(id, seasonId));
      if (!partner) continue;
      const { name, primaryColor, accentColor, logoPath } = partner.secondarySponsor;
      kit.partner = {
        name, primaryColor, accentColor, placement: partner.secondaryLogoPlacement,
        ...(logoPath ? { logoPath } : {}),
      };
    }
  }
  return kits;
}, ["cyclocross-kits-v1"], { revalidate: 180 });

/** Call only with the verified pilot RPC result. Never accept client-selected team IDs. */
export async function loadCxKits(pilot: CxPilotData): Promise<Record<string, CxKit>> {
  const teams = new Set([pilot.teamId]);
  for (const race of pilot.races) for (const rider of race.riders) teams.add(rider.teamId);
  const ids = [...teams].filter(id => uuid.test(id)).sort();
  if (!ids.length) return {};
  const season = pilot.races[0]?.id.slice(0, 36);
  // Optional artwork must never block access to the race itself.
  return cachedKits(season && uuid.test(season) ? season : null, ids).catch(() => ({}));
}
