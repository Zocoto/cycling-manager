import "server-only";

import type { CyclogazetteEdition } from "@/lib/game/cyclogazette";
import type { PublicGameNewsItem } from "@/lib/game/public-game-news";
import { getRiderChampionshipJerseyOverrides } from "@/services/rider-preview-championship-jersey";

const RIDER_HREF = /^\/jeu\/coureurs\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

function portraitRiderId(item: PublicGameNewsItem | null) {
  if (item?.visual?.person.kind !== "rider") return null;
  const links = Array.isArray(item.profileLinks) ? item.profileLinks.filter((link) => link.kind === "rider") : [];
  const label = item.visual.person.label ?? "";
  const matched = links.filter((link) => label.endsWith(link.label));
  const ids = new Set((matched.length ? matched : links)
    .map((link) => RIDER_HREF.exec(link.href)?.[1]).filter((id): id is string => !!id));
  return ids.size === 1 ? [...ids][0] : null;
}

/** Current portraits share one cached title lookup; archived stories and team kits stay intact. */
export async function hydrateCyclogazetteRiderJerseys(edition: CyclogazetteEdition): Promise<CyclogazetteEdition> {
  const { content } = edition;
  const stories = [content.lead, ...content.raceStories, ...content.raceHighlights, ...content.mercatoStories];
  const ids = [...new Set(stories.map(portraitRiderId).filter((id): id is string => !!id))].sort();
  if (!ids.length) return edition;
  try {
    const jerseys = await getRiderChampionshipJerseyOverrides(ids);
    const enrich = (item: PublicGameNewsItem): PublicGameNewsItem => {
      const id = portraitRiderId(item);
      if (!id || item.visual?.person.kind !== "rider") return item;
      return { ...item, visual: { ...item.visual, person: { ...item.visual.person, jersey: jerseys[id] ?? null } } };
    };
    return { ...edition, content: {
      ...content,
      lead: content.lead ? enrich(content.lead) : null,
      raceStories: content.raceStories.map(enrich),
      raceHighlights: content.raceHighlights.map(enrich),
      mercatoStories: content.mercatoStories.map(enrich),
    } };
  } catch (error) {
    console.error("Unable to load Gazette portrait championship jerseys:", error);
    return edition;
  }
}
