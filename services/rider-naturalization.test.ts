import { describe, expect, it, vi } from "vitest";

import { shouldDisplayNaturalizationCard } from "@/lib/game/naturalization";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getProfessionalRiderNaturalizationEligibility } from "./rider-naturalization";

vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));

function installNaturalizationFixture(titleTypes: readonly string[]) {
  const rows: Record<string, unknown> = {
    sporting_directors: { id: "manager" },
    seasons: { id: "season", game_year: 6, current_day_number: 1 },
    team_manager_assignments: { team_id: "team" },
    riders: { country_id: "australia" },
    rider_contracts: { id: "contract" },
    team_seasons: { registration_country_id: "botswana" },
    team_infrastructures: null,
    team_infrastructure_specializations: null,
    rider_naturalization_country_progress: {
      accumulated_days: 84,
      active_since_season_id: null,
      active_since_day_number: null,
      required_days_override: null,
    },
    national_federation_infrastructures: null,
    national_federation_infrastructure_specializations: null,
    countries: [
      { id: "australia", name: "Australie", iso_alpha2: "AU" },
      { id: "botswana", name: "Botswana", iso_alpha2: "BW" },
    ],
  };
  let matchedTitles = titleTypes;
  const titleQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn(function (this: unknown, column: string, allowed: string[]) {
      if (column !== "championship_type") throw new Error(`Unexpected title filter: ${column}`);
      matchedTitles = titleTypes.filter((type) => allowed.includes(type));
      return this;
    }),
    then(resolve: (result: { count: number; error: null }) => unknown) {
      return Promise.resolve({ count: matchedTitles.length, error: null }).then(resolve);
    },
  };
  const from = vi.fn((table: string) => {
    if (table === "rider_national_championship_titles") return titleQuery;
    if (!Object.hasOwn(rows, table)) throw new Error(`Unexpected naturalization query: ${table}`);
    const result = { data: rows[table], error: null };
    return {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue(result),
      returns: vi.fn().mockResolvedValue(result),
    };
  });
  vi.mocked(createSupabaseAdminClient).mockReturnValue(
    { from } as unknown as ReturnType<typeof createSupabaseAdminClient>,
  );
  return titleQuery;
}

const loadEligibility = () => getProfessionalRiderNaturalizationEligibility({
  authUserId: "manager-user",
  riderId: "rider",
});

describe("professional rider naturalization titles", () => {
  it("shows the naturalization card for a rider who has only international titles", async () => {
    const titleQuery = installNaturalizationFixture([
      "continental_oceania_road", "world_road", "quadrennial_time_trial",
    ]);

    const eligibility = await loadEligibility();

    expect(titleQuery.in).toHaveBeenCalledWith("championship_type", ["road", "time_trial"]);
    expect(eligibility).toMatchObject({
      eligible: true,
      reason: "eligible",
      targetCountry: { code: "BW" },
    });
    expect(shouldDisplayNaturalizationCard(eligibility)).toBe(true);
  });

  it.each(["road", "time_trial"])("keeps the manual lock for a national %s title", async (type) => {
    installNaturalizationFixture(["continental_oceania_time_trial", type]);

    const eligibility = await loadEligibility();

    expect(eligibility).toMatchObject({ eligible: false, reason: "champion_locked" });
    expect(shouldDisplayNaturalizationCard(eligibility)).toBe(false);
  });
});
