import type { CycloStickersEditionSummary } from "./cyclo-stickers-persistence";
export type CycloStickersLibraryEntry = CycloStickersEditionSummary & {
  readyToPasteCount?: number;
  tradableDuplicateCount?: number;
  achievementReadyCount?: number;
};

const actionTabs = {
  paste: "coller",
  duplicates: "doubles",
  converter: "convertisseur",
  boosters: "boosters",
  trades: "echanges",
  leaderboard: "classement",
} as const;

export type CycloStickersWorkspaceTab = keyof typeof actionTabs | "library" | "album";

export function getCycloStickersWorkspaceTab(params?: {
  edition?: string;
  saison?: string;
  onglet?: string;
  vue?: string;
}): CycloStickersWorkspaceTab {
  if (!params?.onglet && params?.vue === "coller") return "paste";
  for (const [tab, query] of Object.entries(actionTabs)) {
    if (params?.onglet === query) return tab as keyof typeof actionTabs;
  }
  return params?.edition || params?.saison || params?.onglet || params?.vue ? "album" : "library";
}

export function getCycloStickersActionCount(
  edition: CycloStickersLibraryEntry,
  tab: CycloStickersWorkspaceTab,
) {
  if (tab === "paste") return edition.readyToPasteCount;
  if (tab === "duplicates") return edition.tradableDuplicateCount;
  if (tab === "boosters") return edition.unopenedBoosterCount;
  return undefined;
}

export function cycloStickersWorkspaceHref(
  tab: CycloStickersWorkspaceTab,
  editionId?: string,
  intent?: { card?: number; offer?: number; tradeView?: "inbox" | "compose" },
) {
  if (tab === "library") return "/jeu/album";
  const params = new URLSearchParams();
  if (editionId) params.set("edition", editionId);
  if (tab !== "album") params.set("onglet", actionTabs[tab]);
  if (tab === "trades" && intent?.tradeView) {
    params.set("vue", intent.tradeView === "inbox" ? "recues" : "proposer");
  }
  if ((tab === "album" || tab === "trades") && intent?.card) params.set("carte", String(intent.card));
  if (tab === "trades" && intent?.offer) params.set("offre", String(intent.offer));
  const query = params.toString();
  return query ? `/jeu/album?${query}` : "/jeu/album";
}

export function cycloStickersEditionHref(editionId: string) {
  return cycloStickersWorkspaceHref("album", editionId);
}

export function cycloStickersObjectivesHref(readyOnly = false) {
  return `/jeu/objectifs?onglet=objectifs&groupe=cyclo_stickers${readyOnly ? "&statut=completed" : ""}#objectives-list`;
}

/** All visible labels use the season depicted by the stickers, not the year in
 * which its packs were distributed. These two seasons have distinct meanings. */
export function cycloStickersCollectionLabel(sourceSeason: number) {
  return `Album S${sourceSeason}`;
}
