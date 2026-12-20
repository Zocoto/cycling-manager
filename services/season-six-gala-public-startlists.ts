import "server-only";

import { SPONSORS } from "@/data/sponsors";
import { DEFAULT_AMATEUR_JERSEY, isAmateurJerseyPattern, normalizeHexColor } from "@/lib/amateur-team";
import {
  parseSeasonSixGalaPublicStartlistsPayload,
  type RawSeasonSixGalaPublicTeam,
  type SeasonSixGalaPublicStartlists,
  type SeasonSixGalaPublicTeam,
} from "@/lib/game/season-six-gala-public-startlists";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
const sponsorsByKey = new Map(SPONSORS.map(sponsor => [sponsor.id, sponsor]));

function resolveJersey(team: RawSeasonSixGalaPublicTeam): SeasonSixGalaPublicTeam["jersey"] {
  const variants = team.sponsorCatalogKey ? sponsorsByKey.get(team.sponsorCatalogKey)?.jerseys : undefined;
  const selected = variants?.find(jersey => jersey.id === team.jerseyId)
    ?? variants?.find(jersey => jersey.style === team.jerseyStyle) ?? variants?.[0];
  if (selected) {
    // All catalogue jerseys have a 72 × 90 WebP matching the original style and revision.
    const imagePath = selected.imagePath.split("?")[0].replace("/sponsors/", "/sponsor-mini/");
    return { kind: "sponsor", imagePath };
  }
  const raw = team.amateurJersey;
  const fallback = DEFAULT_AMATEUR_JERSEY;
  return { kind: "amateur", jersey: {
    pattern: raw?.pattern && isAmateurJerseyPattern(raw.pattern) ? raw.pattern : fallback.pattern,
    primaryColor: normalizeHexColor(raw?.primaryColor ?? "") ?? fallback.primaryColor,
    secondaryColor: normalizeHexColor(raw?.secondaryColor ?? "") ?? fallback.secondaryColor,
    accentColor: normalizeHexColor(raw?.accentColor ?? "") ?? fallback.accentColor,
  } };
}

/** One bounded authenticated read. No contracts, private fields or catalogue sent to the client. */
export async function getSeasonSixGalaPublicStartlists(client: Client): Promise<SeasonSixGalaPublicStartlists> {
  const { data, error } = await client.rpc("get_season_six_gala_startlists").abortSignal(AbortSignal.timeout(8000));
  const result = error ? null : parseSeasonSixGalaPublicStartlistsPayload(data);
  if (!result) throw new Error("Impossible de charger les engagés du gala.");
  const kits = new Map<string, SeasonSixGalaPublicTeam["jersey"]>();
  return {
    ...result,
    courses: result.courses.map(course => ({
      ...course,
      teams: course.teams.map(team => {
        const { teamId, name, futureName, identityReady, riders } = team;
        const jersey = kits.get(teamId) ?? resolveJersey(team);
        kits.set(teamId, jersey);
        return { teamId, name, futureName, identityReady, riders, jersey };
      }),
    })),
  };
}
