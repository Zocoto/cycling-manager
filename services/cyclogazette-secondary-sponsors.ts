import "server-only";

import type { CyclogazetteEdition } from "@/lib/game/cyclogazette";
import type { PublicGameNewsItem } from "@/lib/game/public-game-news";
import { compactDataCache } from "@/lib/performance/compact-data-cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  loadPublicGameNewsSecondarySponsors,
  publicGameNewsTeamSeasonKey,
} from "@/services/public-game-news-secondary-sponsors";

const TEAM_HREF = /^\/jeu\/equipes\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

// Only legacy editions need this lookup. New publications carry the full visual
// snapshot, including explicit nulls when the team had no secondary sponsor.
const loadLegacySecondarySponsors = compactDataCache(
  async (seasonId: string, publishedAt: string, teamIds: string[]) => {
    const identities = await loadPublicGameNewsSecondarySponsors(
      createSupabaseAdminClient(),
      { teamSeasons: teamIds.map((teamId) => ({ team_id: teamId, season_id: seasonId })), at: publishedAt },
    );
    return [...identities];
  },
  ["cyclogazette-legacy-secondary-sponsors-v1"],
  { revalidate: 3600 },
);

function legacyTeamId(item: PublicGameNewsItem | null): string | null {
  const team = item?.visual?.team;
  if (!team || team.jerseyArtwork.kind !== "sponsor"
    || Object.hasOwn(team, "secondarySponsor")
    || Object.hasOwn(team, "secondaryLogoPlacement")) return null;

  const teamLinks = item?.profileLinks?.filter((link) => link.kind === "team") ?? [];
  const matchingLinks = teamLinks.filter((link) => link.label === team.name);
  const candidates = matchingLinks.length > 0 ? matchingLinks : teamLinks;
  const ids = new Set(candidates.map((link) => TEAM_HREF.exec(link.href)?.[1]).filter((id): id is string => Boolean(id)));
  // Never guess a team from its name or from an ambiguous transfer article.
  return ids.size === 1 ? [...ids][0] : null;
}

/** Restore missing logo metadata without changing the stored jersey or news. */
export async function hydrateCyclogazetteSecondarySponsors(
  edition: CyclogazetteEdition,
  seasonId: string,
): Promise<CyclogazetteEdition> {
  const { content } = edition;
  const stories = [content.lead, ...content.raceStories, ...content.raceHighlights, ...content.mercatoStories];
  const teamIds = [...new Set(stories.map(legacyTeamId).filter((id): id is string => Boolean(id)))].sort();
  if (teamIds.length === 0) return edition;

  try {
    const identities = new Map(await loadLegacySecondarySponsors(seasonId, edition.publishedAt, teamIds));
    const enrich = (item: PublicGameNewsItem): PublicGameNewsItem => {
      const teamId = legacyTeamId(item);
      if (!teamId || !item.visual?.team) return item;
      const secondary = identities.get(publicGameNewsTeamSeasonKey(teamId, seasonId));
      return {
        ...item,
        visual: {
          ...item.visual,
          team: {
            ...item.visual.team,
            secondarySponsor: secondary?.secondarySponsor ?? null,
            secondaryLogoPlacement: secondary?.secondaryLogoPlacement ?? null,
          },
        },
      };
    };
    return {
      ...edition,
      content: {
        ...content,
        lead: content.lead ? enrich(content.lead) : null,
        raceStories: content.raceStories.map(enrich),
        raceHighlights: content.raceHighlights.map(enrich),
        mercatoStories: content.mercatoStories.map(enrich),
      },
    };
  } catch (error) {
    // A missing cosmetic overlay must never make the newspaper unavailable.
    console.error("Unable to restore archived Gazette secondary sponsors:", error);
    return edition;
  }
}
