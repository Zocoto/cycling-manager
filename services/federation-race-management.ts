import "server-only";

import type { FederationRaceCategoryCode } from "@/lib/game/federation-race-creation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type RaceChangeAction = "promote" | "demote" | "retire";

export type ManagedRaceCategory = FederationRaceCategoryCode | "world";

export type RaceDecision = {
  race_id: string;
  change_id: string | null;
  action: RaceChangeAction | null;
  status: "voting" | "approved" | "rejected" | "conflict" | null;
  source_category: FederationRaceCategoryCode;
  target_category: ManagedRaceCategory | null;
  qualifying_season: number | null;
  world_taken: boolean;
  last_start_at: string | null;
  stage_count: number;
  promotion_cost: number;
  vote_closes_at: string | null;
  electorate_count: number;
  approve_votes: number;
  reject_votes: number;
  viewer_vote: "approve" | "reject" | null;
  can_vote: boolean;
  blocked_reason: string | null;
};

export type RaceAccounts = {
  race_id: string;
  race_edition_id: string;
  category_code: ManagedRaceCategory;
  stage_count: number;
  starter_count: number;
  country_count: number;
  starter_target: number;
  country_target: number;
  office_level: number;
  maintenance_cost: number;
  gross_revenue: number | null;
  net_return: number | null;
  is_completed: boolean;
  first_edition_included: boolean;
  is_preview: boolean;
};

export type FederationRaceManagement = {
  decisions: RaceDecision[] | null;
  accounts: RaceAccounts[] | null;
};

// One country-wide read per dataset. Keep voting available if a statement is unavailable.
export async function getFederationRaceManagement({
  countryId, seasonId, viewerTeamId,
}: {
  countryId: string;
  seasonId: string;
  viewerTeamId: string | null;
}): Promise<FederationRaceManagement> {
  const admin = createSupabaseAdminClient();
  const scope = { p_country_id: countryId, p_season_id: seasonId };
  const [decisions, accounts] = await Promise.all([
    admin.rpc("get_federation_race_promotion_options", { ...scope, p_team_id: viewerTeamId }),
    admin.rpc("get_federation_race_economics", scope),
  ]);
  if (decisions.error) console.error("Décisions fédérales indisponibles", decisions.error);
  if (accounts.error) console.error("Bilan des épreuves indisponible", accounts.error);
  return {
    decisions: Array.isArray(decisions.data) ? decisions.data : null,
    accounts: Array.isArray(accounts.data) ? accounts.data : null,
  };
}
