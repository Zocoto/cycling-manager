import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DirectorSeasonAwardShelf } from "./director-season-award-shelf";

describe("DirectorSeasonAwardShelf", () => {
  it("conserve une médaille Collectionneur et le détail des albums de chaque saison précédente", () => {
    const markup = renderToStaticMarkup(<DirectorSeasonAwardShelf awards={[
      { id: "collector-s6", key: "sticker_collector", title: "Le Collectionneur", description: "Album",
        seasonName: "Saison 6", gameYear: 6, statValue: 30, statLabel: "vignettes collées",
        metadata: { detail: "Album S5 · 30/72 vignettes · 41,67 %" } },
      { id: "collector-s7", key: "sticker_collector", title: "Le Collectionneur", description: "Album",
        seasonName: "Saison 7", gameYear: 7, statValue: 44, statLabel: "vignettes collées",
        metadata: { detail: "Album S6 · 44/80 vignettes · 55,00 %" } },
    ]} />);

    expect(markup.match(/data-season-award-medal="sticker_collector"/g)).toHaveLength(1);
    expect(markup).toContain("1 médaille");
    expect(markup).toContain("(S6/7)");
    expect(markup).toContain("Album S5 · 30/72 vignettes · 41,67 %");
    expect(markup).toContain("Album S6 · 44/80 vignettes · 55,00 %");
    expect(markup).toContain('aria-label="Le Collectionneur, Saison 6, Saison 7"');
    expect(markup).toContain('data-season-award-icon="album"');
  });

  it("conserve une médaille Poupou avec le coureur et le compteur de chaque saison", () => {
    const markup = renderToStaticMarkup(<DirectorSeasonAwardShelf awards={[
      { id: "poupou-s5", key: "poupou", title: "Trophée Poupou", description: "Deuxièmes places",
        seasonName: "Saison 5", gameYear: 5, statValue: 12, statLabel: "deuxièmes places",
        metadata: { detail: "Anaïs Martin · 12 deuxièmes places" } },
      { id: "poupou-s6", key: "poupou", title: "Trophée Poupou", description: "Deuxièmes places",
        seasonName: "Saison 6", gameYear: 6, statValue: 9, statLabel: "deuxièmes places",
        metadata: { detail: "Alix Dupont · 9 deuxièmes places" } },
    ]} />);

    expect(markup.match(/data-season-award-medal="poupou"/g)).toHaveLength(1);
    expect(markup).toContain("1 médaille");
    expect(markup).toContain("(S5/6)");
    expect(markup).toContain("Anaïs Martin · 12 deuxièmes places");
    expect(markup).toContain("Alix Dupont · 9 deuxièmes places");
    expect(markup).toContain('aria-label="Trophée Poupou, Saison 5, Saison 6"');
    expect(markup).toContain('data-season-award-icon="runner-up"');
  });

  it("fusionne les médailles répétées et conserve le détail de toutes les saisons", () => {
    const markup = renderToStaticMarkup(<DirectorSeasonAwardShelf awards={
      [3, 1, 2, 10].map((season) => ({
        id: `builder-${season}`, key: "builder", title: "Le Bâtisseur",
        description: "Investissements", seasonName: `Saison ${season}`,
        gameYear: season, statValue: season * 100, statLabel: "€ investis",
      }))
    } />);
    expect(markup.match(/data-season-award-medal="builder"/g)).toHaveLength(1);
    expect(markup).toContain("1 médaille");
    expect(markup).toContain("(S1/2/3/10)");
    for (const season of [1, 2, 3, 10]) {
      expect(markup).toContain(`Saison ${season}`);
    }
    expect(markup).toContain("100 € investis");
    expect(markup).toContain("300 € investis");
  });

  it("n’affiche rien en l’absence de médailles", () => {
    expect(renderToStaticMarkup(<DirectorSeasonAwardShelf awards={[]} />)).toBe("");
  });

  it("affiche des médailles identifiées par saison et trie la plus récente en premier", () => {
    const markup = renderToStaticMarkup(
      <DirectorSeasonAwardShelf
        awards={[
          {
            id: "old-builder",
            key: "builder",
            title: "Le Bâtisseur",
            description: "Ancienne saison",
            seasonName: "Saison 2",
            gameYear: 2,
            statValue: 500_000,
            statLabel: "€ investis",
          },
          {
            id: "new-negotiator",
            key: "negotiator",
            title: "Le Négociateur",
            description: "Nouvelle saison",
            seasonName: "Saison 3",
            gameYear: 3,
            statValue: 12,
            statLabel: "offres envoyées",
          },
        ]}
      />,
    );

    expect(markup).toContain("Awards du DS");
    expect(markup).toContain("S3");
    expect(markup).toContain("S2");
    expect(markup).toContain('data-season-award-medal="negotiator"');
    expect(markup.indexOf("S3")).toBeLessThan(markup.indexOf("S2"));
  });
});
