import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { InventoryItemIllustration } from "@/components/game/inventory-item-illustration";

describe("InventoryItemIllustration", () => {
  it("draws the two R&D clocks with separate palettes and no architecture icon", () => {
    const notebook = renderToStaticMarkup(<InventoryItemIllustration name="Carnet d’essais" iconKey="rnd-notebook" effectKind="equipment_rnd_time_reduction" />);
    const protocol = renderToStaticMarkup(<InventoryItemIllustration name="Protocole d’innovation" iconKey="rnd-innovation" effectKind="equipment_rnd_time_reduction" />);
    expect(notebook).toContain('data-inventory-illustration="research-notebook"');
    expect(protocol).toContain('data-inventory-illustration="research-innovation"');
    expect(notebook).toContain("#8AD8E8");
    expect(protocol).toContain("#F2C94C");
    for (const markup of [notebook, protocol]) {
      expect(markup).toContain("<svg");
      expect(markup).not.toContain("<img");
      expect(markup).not.toContain('data-inventory-illustration="architect"');
    }
  });
  it("uses a signed contract for a Bon de sortie without confusing junior promotion", () => {
    const markup = renderToStaticMarkup(<InventoryItemIllustration name="Bon de sortie" iconKey="contract-release" effectKind="contract_release" />);
    expect(markup).toContain('data-inventory-illustration="contract-release"');
    expect(markup).not.toContain('data-inventory-illustration="youth"');
  });
  it("dessine chaque consommable en SVG natif sans image externe", () => {
    const markup = renderToStaticMarkup(
      <InventoryItemIllustration
        name="Loupe du recruteur"
        iconKey="scouting-clarity"
        effectKind="scouting_visibility"
      />,
    );

    expect(markup).toContain("<svg");
    expect(markup).toContain('data-inventory-illustration="scouting"');
    expect(markup).toContain("Illustration de Loupe du recruteur");
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain("data:image");
  });

  it("conserve une illustration dédiée pour les grandes familles d’objets", () => {
    const medical = renderToStaticMarkup(
      <InventoryItemIllustration
        name="Trousse de récupération"
        iconKey="medical"
        category="injury_care"
      />,
    );
    const architect = renderToStaticMarkup(
      <InventoryItemIllustration
        name="Équerre de chantier"
        iconKey="architect"
        effectKind="construction_time_reduction"
      />,
    );

    expect(medical).toContain('data-inventory-illustration="medical"');
    expect(architect).toContain('data-inventory-illustration="architect"');
  });
});
