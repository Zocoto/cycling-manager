import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { halloweenToInventoryItems } from "@/lib/game/halloween-inventory";
import type { InventoryCategory, TeamInventoryItem } from "@/lib/game/inventory";
import { InventoryItemSections } from "./inventory-item-sections";

function render(category: InventoryCategory | null, items: TeamInventoryItem[]) {
  return renderToStaticMarkup(
    <InventoryItemSections category={category} items={items}>
      {item => <article key={item.id} id={item.id}>{item.name}</article>}
    </InventoryItemSections>,
  );
}

describe("InventoryItemSections", () => {
  const stock = halloweenToInventoryItems({
    "scouts-candy": 1, "full-moon-elixir": 1, "pumpkin-juice": 3,
  });
  it("only links to populated sections, counts units and renders each stack once", () => {
    const html = render("other", stock);
    expect(html.match(/href="#divers-[^"]+"/g)).toEqual(['href="#divers-fitness"', 'href="#divers-scouting"']);
    expect(html).toContain('id="divers-fitness"');
    expect(html).toContain('id="divers-scouting"');
    expect(html).toContain("4 objets");
    expect(html).toContain("1 objet<");
    expect(html.indexOf("Jus de citrouille")).toBeLessThan(html.indexOf("Élixir de pleine lune"));
    expect(html.match(/<article /g)).toHaveLength(stock.length);
    for (const item of stock) expect(html).toContain(`id="${item.id}"`);
  });
  it("omits redundant shortcuts for a single effect family", () => {
    const html = render("other", stock.slice(0, 1));
    expect(html).toContain("Détection et juniors");
    expect(html).not.toContain("<nav");
    expect(html).not.toContain("Tous les effets");
  });
  it("leaves all items and other categories in the original order", () => {
    const html = render(null, stock);
    expect(html).not.toContain("divers-");
    expect(html.indexOf("Élixir de pleine lune")).toBeLessThan(html.indexOf("Jus de citrouille"));
    const care = render("injury_care", halloweenToInventoryItems({ "mummy-bandage": 1 }));
    expect(care).toContain("Bandage de momie");
    expect(care).not.toContain("<section");
  });
});
