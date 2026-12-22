export type MobileNavigationGroup = {
  readonly label: string;
  readonly links: ReadonlyArray<readonly [string, string]>;
};

export const MOBILE_VISIBLE_DESTINATIONS = new Set([
  "/jeu",
  "/jeu/effectif",
  "/jeu/transferts",
  "/jeu/calendrier",
  "/jeu/preparation-course",
  "/jeu/resultats",
  "/jeu/messagerie",
  "/jeu/chat",
  "/jeu/gazette",
  "/jeu/recherche",
  "/jeu/directeur-sportif",
  "/guide",
]);

export function getMobileMoreNavigationGroups<T extends MobileNavigationGroup>(
  groups: ReadonlyArray<T>,
  privateRaceHref?: string,
) {
  return groups
    .map((group) => ({
      ...group,
      links: group.links.filter(
        ([, href]) => href !== privateRaceHref && !MOBILE_VISIBLE_DESTINATIONS.has(href),
      ),
    }))
    .filter((group) => group.links.length > 0);
}
