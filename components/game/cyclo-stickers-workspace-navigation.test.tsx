import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CycloStickersLibraryEntry } from "@/lib/game/cyclo-stickers-library";
import { CycloStickersWorkspaceNavigation } from "./cyclo-stickers-workspace-navigation";

const editions: CycloStickersLibraryEntry[] = [
  { editionId: "final-s6", sourceSeasonId: "s6", collectionSeasonId: "s7", sourceSeason: 6, collectionSeason: 7,
    totalCards: 72, pastedCount: 0, ownedCount: 2, completionPercent: 0, unopenedBoosterCount: 1, readyToPasteCount: 2 },
  { editionId: "final-s5", sourceSeasonId: "s5", collectionSeasonId: "s6", sourceSeason: 5, collectionSeason: 6,
    totalCards: 72, pastedCount: 9, ownedCount: 12, completionPercent: 13, unopenedBoosterCount: 2, readyToPasteCount: 3 },
  { editionId: "final-s4", sourceSeasonId: "s4", collectionSeasonId: "s5", sourceSeason: 4, collectionSeason: 5,
    totalCards: 72, pastedCount: 68, ownedCount: 72, completionPercent: 94, unopenedBoosterCount: 0, readyToPasteCount: 4 },
];

describe("menu commun Cyclo-Stickers", () => {
  it("donne les actions et les compteurs cumulés dès la bibliothèque", () => {
    const html = renderToStaticMarkup(<CycloStickersWorkspaceNavigation editions={editions} tab="library" pendingIncomingCount={2} />);

    expect(html).toContain('href="/jeu/album?onglet=coller"');
    expect(html).toMatch(/Vignettes<span[^>]+>9<\/span>/);
    expect(html).toMatch(/Boosters<span[^>]+>3<\/span>/);
    expect(html).toMatch(/Échanges<span[^>]+>2<\/span>/);
    expect(html).toContain('href="/jeu/album?onglet=echanges&amp;vue=recues"');
    expect(html).toContain('href="/jeu/objectifs?onglet=objectifs&amp;groupe=cyclo_stickers#objectives-list"');
    expect(html).not.toContain("onglet=succes");
    expect(html).not.toContain('aria-label="Changer de saison"');
  });

  it("conserve les destinations sur un navigateur sans URLSearchParams.size", () => {
    const prototype = URLSearchParams.prototype;
    const size = Object.getOwnPropertyDescriptor(prototype, "size");
    Reflect.deleteProperty(prototype, "size");

    try {
      const library = renderToStaticMarkup(
        <CycloStickersWorkspaceNavigation editions={editions} tab="library" pendingIncomingCount={2} />,
      );
      for (const destination of ["coller", "boosters", "echanges&amp;vue=recues", "classement"]) {
        expect(library).toContain(`href="/jeu/album?onglet=${destination}"`);
      }

      const stickers = renderToStaticMarkup(
        <CycloStickersWorkspaceNavigation editions={editions} tab="paste" selectedEditionId="final-s5" pendingIncomingCount={0} />,
      );
      expect(stickers).toContain('href="/jeu/album?onglet=doubles"');
      expect(stickers).toContain('href="/jeu/album?edition=final-s5&amp;onglet=convertisseur"');
      expect(stickers).toContain('href="/jeu/album?edition=final-s4&amp;onglet=coller"');
    } finally {
      if (size) Object.defineProperty(prototype, "size", size);
    }
  });

  it("renvoie les récompenses disponibles vers les succès à récupérer", () => {
    const withRewards = editions.map((edition, index) => ({ ...edition, achievementReadyCount: index }));
    const html = renderToStaticMarkup(<CycloStickersWorkspaceNavigation editions={withRewards} tab="album" pendingIncomingCount={0} />);

    expect(html).toContain('href="/jeu/objectifs?onglet=objectifs&amp;groupe=cyclo_stickers&amp;statut=completed#objectives-list"');
    expect(html).toMatch(/Récompenses à récupérer<span[^>]+>3<\/span>/);
  });

  it("garde le même outil quand on change de saison", () => {
    const html = renderToStaticMarkup(
      <CycloStickersWorkspaceNavigation editions={editions} tab="paste" pendingIncomingCount={0} selectedEditionId="final-s5" />,
    );

    for (const season of [4, 5, 6]) {
      expect(html).toContain(`href="/jeu/album?edition=final-s${season}&amp;onglet=coller"`);
    }
    expect(html).toMatch(/aria-current="page"[^>]*href="\/jeu\/album\?edition=final-s5&amp;onglet=coller"[^>]*>S5/);
    expect(html).toContain('href="/jeu/album?edition=final-s5&amp;onglet=convertisseur"');
  });

  it("ne limite pas les échanges à une seule saison", () => {
    const html = renderToStaticMarkup(
      <CycloStickersWorkspaceNavigation editions={editions} tab="trades" pendingIncomingCount={1} selectedEditionId="final-s5" />,
    );

    expect(html).toContain('data-sticker-workspace="trades"');
    expect(html).not.toContain('aria-label="Changer de saison"');
  });
});
