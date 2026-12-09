import { beforeEach, describe, expect, it, vi } from "vitest";
import { SPONSORS } from "@/data/sponsors";
import { getSecondarySponsorLogoBackgroundColor } from "@/lib/game/secondary-sponsor-logo-backgrounds";
import {
  loadPublicGameNewsSecondarySponsors,
  publicGameNewsTeamSeasonKey,
} from "./public-game-news-secondary-sponsors";

const mock = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => mock.admin }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCyclogazetteNewsItems } from "./public-game-news";

type Row = Record<string, unknown>;
const at = "2026-12-09T19:00:00.000Z";
const teamSeasons = [{ team_id: "team", season_id: "s6" }];
const brand = SPONSORS.find(sponsor => sponsor.id === "azur-logistics")!;

function contract(overrides: Row = {}): Row {
  return {
    team_id: "team", season_id: "s6", secondary_sponsor_id: "partner", status: "active",
    signed_at: "2026-12-01T10:00:00Z", activated_at: "2026-12-01T10:00:00Z", completed_at: null,
    logo_x_percent: "47.5", logo_y_percent: "51", logo_scale: "0.8", logo_rotation_degrees: "-10", logo_color_mode: "white",
    ...overrides,
  };
}

function fixture(contracts: Row[] = [contract()]) {
  const rows: Record<string, Row[]> = {
    secondary_sponsor_contracts: contracts,
    secondary_sponsor_catalog: [{ id: "partner", catalog_key: `library-${brand.id}`, country_id: "country", name: brand.name,
      prestige: 3, primary_color: "#123456", accent_color: "#abcdef", logo_variant: "wordmark" }],
    countries: [{ id: "country", name: "France", iso_alpha2: brand.countryCode }],
  };
  const queries: Array<{ table: string; filters: Array<[string, string, unknown]> }> = [];
  const failures = new Map<string, string>();
  const from = (table: string) => {
    const filters: Array<[string, string, unknown]> = [];
    let maximum = Infinity;
    const finish = () => {
      queries.push({ table, filters: [...filters] });
      const data = (rows[table] ?? []).filter(row => filters.every(([operation, key, value]) => {
        if (operation === "in") return (value as unknown[]).includes(row[key]);
        if (operation === "lte") return String(row[key]) <= String(value);
        if (operation === "neq") return row[key] !== value;
        return row[key] === value;
      })).slice(0, maximum);
      return Promise.resolve({ data, count: data.length, error: failures.has(table) ? { message: failures.get(table)! } : null });
    };
    const query = {
      select: () => query, order: () => query, not: () => query, is: () => query,
      eq: (key: string, value: unknown) => { filters.push(["eq", key, value]); return query; },
      neq: (key: string, value: unknown) => { filters.push(["neq", key, value]); return query; },
      in: (key: string, value: unknown[]) => { filters.push(["in", key, value]); return query; },
      lte: (key: string, value: unknown) => { filters.push(["lte", key, value]); return query; },
      limit: (limit: number) => { maximum = limit; return query; },
      returns: finish,
      then: (resolve: (value: unknown) => unknown) => finish().then(resolve),
    };
    return query;
  };
  mock.admin = { from, rpc: vi.fn(async () => ({ data: [], error: null })) };
  return { admin: createSupabaseAdminClient(), rows, queries, failures };
}

beforeEach(() => vi.clearAllMocks());

describe("public news secondary sponsor snapshots", () => {
  it("loads all requested team/season pairs in three bounded queries and preserves logo placement", async () => {
    const f = fixture([contract(), contract({ team_id: "second-team" })]);
    const partners = await loadPublicGameNewsSecondarySponsors(f.admin, { at,
      teamSeasons: [...teamSeasons, { team_id: "second-team", season_id: "s6" }, ...teamSeasons] });
    expect(partners.size).toBe(2);
    expect(partners.get(publicGameNewsTeamSeasonKey("team", "s6"))).toEqual({
      secondarySponsor: { id: "partner", name: brand.name, countryCode: brand.countryCode, countryName: "France", prestige: 3,
        primaryColor: "#123456", accentColor: "#abcdef", logoVariant: "wordmark", logoPath: brand.logoPath,
        sector: brand.sector, logoBackgroundColor: getSecondarySponsorLogoBackgroundColor(brand.logoPath) },
      secondaryLogoPlacement: { xPercent: 47.5, yPercent: 51, scale: 0.8, rotationDegrees: -10, colorMode: "white" },
    });
    expect(f.queries.map(query => query.table)).toEqual(["secondary_sponsor_contracts", "secondary_sponsor_catalog", "countries"]);
    expect(f.queries[0].filters).toContainEqual(["in", "team_id", ["team", "second-team"]]);
    expect(f.queries[0].filters).toContainEqual(["in", "season_id", ["s6"]]);
  });

  it("never substitutes another season or the crossed pairs of a batch", async () => {
    const f = fixture([contract(), contract({ team_id: "other", season_id: "s5" }), contract({ team_id: "other" }), contract({ season_id: "s5" })]);
    const partners = await loadPublicGameNewsSecondarySponsors(f.admin, { at,
      teamSeasons: [{ team_id: "team", season_id: "s6" }, { team_id: "other", season_id: "s5" }] });
    expect([...partners.keys()]).toEqual(["team:s6", "other:s5"]);
  });

  it.each([
    { status: "planned" },
    { signed_at: "2026-12-10T00:00:00Z" },
    { activated_at: "2026-12-10T00:00:00Z" },
    { status: "terminated", completed_at: "2026-12-09T18:00:00Z" },
    { status: "terminated", completed_at: null },
  ])("excludes a sponsor not effective at issue publication: %s", async overrides => {
    const f = fixture([contract(overrides)]);
    expect((await loadPublicGameNewsSecondarySponsors(f.admin, { teamSeasons, at })).size).toBe(0);
    expect(f.queries).toHaveLength(1);
  });

  it.each([
    { status: "completed", completed_at: "2026-12-10T00:00:00Z" },
    { status: "completed", completed_at: "2026-12-08T00:00:00Z" },
    { status: "terminated", completed_at: "2026-12-10T00:00:00Z" },
  ])("keeps historical sponsorship after the contract lifecycle moves on: %s", async overrides => {
    const f = fixture([contract(overrides)]);
    expect((await loadPublicGameNewsSecondarySponsors(f.admin, { teamSeasons, at })).size).toBe(1);
  });

  it("does not borrow a library logo when the historical brand name no longer matches", async () => {
    const f = fixture();
    f.rows.secondary_sponsor_catalog[0].name = "Original local partner";
    const partners = await loadPublicGameNewsSecondarySponsors(f.admin, { teamSeasons, at });
    expect(partners.get("team:s6")?.secondarySponsor.name).toBe("Original local partner");
    expect(partners.get("team:s6")?.secondarySponsor.logoPath).toBeUndefined();
  });

  it("makes no query for an empty batch or an invalid historical date", async () => {
    const f = fixture();
    expect((await loadPublicGameNewsSecondarySponsors(f.admin, { teamSeasons: [], at })).size).toBe(0);
    expect((await loadPublicGameNewsSecondarySponsors(f.admin, { teamSeasons, at: "invalid" })).size).toBe(0);
    expect(f.queries).toHaveLength(0);
  });

  it.each([false, true])("snapshots a new race visual and leaves failed lookups recoverable (lookup failure: %s)", async lookupFails => {
    const f = fixture();
    const primary = SPONSORS[0];
    f.rows.post_race_news_events = [{ id: "news", race_edition_id: "race", stage_id: "stage", event_kind: "classification", title: "A victory", detail: "Details",
      featured_rider_id: "rider", featured_team_id: "team", happened_at: "2026-12-09T14:00:00Z" }];
    f.rows.riders = [{ id: "rider", first_name: "Jean", last_name: "Martin", avatar_profile_key: "europe_west", avatar_seed: "123" }];
    f.rows.team_seasons = [{ id: "ts", team_id: "team", season_id: "s6", display_name: "The team", created_at: "2026-12-01" }];
    f.rows.race_editions = [{ id: "race", race_category_id: "category", display_name: "Race", races: { slug: "race" }, stages: [] }];
    f.rows.stages = [{ id: "stage", race_edition_id: "race", stage_number: 1 }];
    f.rows.teams = [{ id: "team", amateur_jersey_pattern: "classic", amateur_jersey_primary_color: "#123456", amateur_jersey_secondary_color: "#ffffff", amateur_jersey_accent_color: "#abcdef" }];
    f.rows.team_sponsor_contracts = [{ id: "primary-contract", team_id: "team", sponsor_id: "primary", selected_jersey_id: primary.jerseys[0].id,
      role: "principal", status: "active", signed_at: "2026-12-01T00:00:00Z", created_at: "2026-12-01T00:00:00Z" }];
    f.rows.sponsors = [{ id: "primary", catalog_key: primary.id }];
    if (lookupFails) f.failures.set("secondary_sponsor_contracts", "Temporary read failure");
    let items = await getCyclogazetteNewsItems(["race"]);
    if (lookupFails) {
      const missing = items.find(item => item.id === "race-recap:news")?.visual?.team;
      expect(missing?.jerseyArtwork).toEqual({ kind: "sponsor", imagePath: primary.jerseys[0].imagePath });
      expect(missing).not.toHaveProperty("secondarySponsor");
      expect(missing).not.toHaveProperty("secondaryLogoPlacement");
      f.failures.delete("secondary_sponsor_contracts");
      items = await getCyclogazetteNewsItems(["race"]);
    }
    const team = items.find(item => item.id === "race-recap:news")?.visual?.team;
    expect(team?.jerseyArtwork).toEqual({ kind: "sponsor", imagePath: primary.jerseys[0].imagePath });
    expect(team?.secondarySponsor?.name).toBe(brand.name);
    expect(team?.secondaryLogoPlacement?.colorMode).toBe("white");
    expect(f.queries.filter(query => query.table === "secondary_sponsor_contracts")).toHaveLength(lookupFails ? 2 : 1);
  });
});
