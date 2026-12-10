import { describe, expect, it, vi } from "vitest";

import { getPublishedJuniorRiderProfile } from "./published-junior-rider-profile";

const riderId = "4d317908-d942-4e1a-8d75-4f464ef7c49b";

const raceResult = {
  id: "junior-final",
  race_edition_id: "junior-nationals",
  rider_name: "Junior sélectionné",
  team_name: "France",
  country_code: "FR",
  result_scope: "general",
  rank: 7,
  elapsed_time_seconds: 4660,
  gap_to_winner_seconds: 20,
  edition: { name: "Championnat national junior", status: "completed", race_format: "one_day", season: { name: "Saison 5" } },
  stage: null,
};

function fixture(data: unknown[], error: { message: string } | null = null) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    returns: vi.fn().mockResolvedValue({ data, error }),
  };
  const from = vi.fn().mockReturnValue(query);
  return {
    supabase: { from } as unknown as Parameters<typeof getPublishedJuniorRiderProfile>[0],
    from,
    query,
  };
}

describe("published junior rider profile", () => {
  it("loads a former season’s federation result using only one bounded results read", async () => {
    const { supabase, from, query } = fixture([raceResult]);

    expect(await getPublishedJuniorRiderProfile(supabase, riderId)).toEqual({
      riderName: "Junior sélectionné",
      teamName: "France",
      countryCode: "FR",
      results: [{
        id: "junior-final",
        raceName: "Championnat national junior",
        seasonName: "Saison 5",
        scope: "general",
        stageName: null,
        rank: 7,
        elapsedTimeSeconds: 4660,
        gapToWinnerSeconds: 20,
      }],
    });
    expect(from).toHaveBeenCalledExactlyOnceWith("development_race_results");
    expect(query.eq).toHaveBeenCalledExactlyOnceWith("academy_rider_id", riderId);
    expect(query.in.mock.calls).toEqual([
      ["edition.status", ["planned", "completed"]],
      ["edition.season.status", ["active", "completed"]],
    ]);
    expect(query.select.mock.calls[0][0]).not.toMatch(/\*|youth_academy_riders|training|potential|ratings/);
    expect(query.limit).toHaveBeenCalledExactlyOnceWith(100);
  });

  it("opens a stage result from an ongoing tour and skips its unpublished final classification", async () => {
    const ongoingEdition = { name: "Mini-tour junior", status: "planned", race_format: "stage_race", season: { name: "Saison 6" } };
    const { supabase } = fixture([
      {
        ...raceResult,
        id: "unpublished-final",
        race_edition_id: "ongoing-tour",
        rider_name: "Nom provisoire",
        edition: ongoingEdition,
      },
      {
        ...raceResult,
        id: "stage-1",
        race_edition_id: "ongoing-tour",
        result_scope: "stage",
        edition: ongoingEdition,
        stage: { name: "Première étape" },
      },
      raceResult,
    ]);

    const profile = await getPublishedJuniorRiderProfile(supabase, riderId);
    expect(profile?.riderName).toBe(raceResult.rider_name);
    expect(profile?.results).toMatchObject([
      { id: "stage-1", raceName: "Mini-tour junior", stageName: "Première étape", scope: "stage" },
      { id: "junior-final", scope: "general" },
    ]);
  });

  it("shows only the final classification of a one-day race when its stage row duplicates it", async () => {
    const tour = { ...raceResult.edition, name: "Tour junior", race_format: "stage_race" };
    const { supabase } = fixture([
      { ...raceResult, id: "junior-stage", result_scope: "stage", stage: { name: "Course en ligne" } },
      raceResult,
      { ...raceResult, id: "tour-final", race_edition_id: "tour", edition: tour },
      {
        ...raceResult,
        id: "tour-stage",
        race_edition_id: "tour",
        edition: tour,
        result_scope: "stage",
        stage: { name: "Première étape" },
      },
    ]);

    const profile = await getPublishedJuniorRiderProfile(supabase, riderId);
    expect(profile?.results.map((result) => result.id)).toEqual(["junior-final", "tour-final", "tour-stage"]);
  });

  it("returns no profile for a junior who has no published result", async () => {
    const { supabase } = fixture([]);
    expect(await getPublishedJuniorRiderProfile(supabase, riderId)).toBeNull();
  });

  it("propagates data failures instead of reporting a false 404", async () => {
    const { supabase } = fixture([], { message: "Connexion interrompue" });
    await expect(getPublishedJuniorRiderProfile(supabase, riderId)).rejects.toThrow("Connexion interrompue");
  });
});
