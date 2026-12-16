import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { translateUiText } from "./ui-translations";
import equivalences from "../game/consumable-equivalences.json";

describe("R&D reward English copy", () => {
  it.each([
    ["Carnet d’essais", "Test Notebook"],
    ["Protocole d’innovation", "Innovation Protocol"],
    ["Choisir une recherche", "Choose a research project"],
    ["Accélérer cette recherche", "Accelerate this research"],
    ["Stock disponible : 8 · Quantité maximale utile : 2", "Available stock: 8 · Maximum useful quantity: 2"],
    ["Jours retirés : 7 · Jours restants : 1", "Days removed: 7 · Days remaining: 1"],
    ["Cadre d’essai · Alice · 1 jour restant", "Cadre d’essai · Alice · 1 day remaining"],
    ["Cadre d’essai · Alice · 8 jours restants", "Cadre d’essai · Alice · 8 days remaining"],
  ])("translates %s", (source, expected) => expect(translateUiText(source)).toBe(expected));

  it("translates both catalogues without changing their two-day and seven-day effects", () => {
    for (const group of equivalences.filter((entry) => entry.key.startsWith("rnd-"))) {
      for (const source of [group.name, group.description, group.effectSummary]) expect(translateUiText(source)).not.toBe(source);
    }
    expect(translateUiText("Retire 7 jours à une recherche R&D active · 1 jour minimum restant")).toContain("7 days");
  });

  it("covers every backend refusal even though SQL is outside the UI source scanner", () => {
    const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261216163041_add_equipment_rnd_time_consumables.sql"), "utf8");
    const messages = [...sql.matchAll(/(?:raise exception\s+|message\s*=\s*)'([^']*(?:''[^']*)*)'/g)]
      .map((match) => match[1].replaceAll("''", "'"))
      .filter((message) => !message.startsWith("Unexpected "));
    expect(messages.length).toBeGreaterThan(10);
    for (const message of messages) expect(translateUiText(message), message).not.toBe(message);
    expect(translateUiText("Carnet d’essais × 2 utilisé(s) : 4 jour(s) retiré(s), 1 restant(s) pour cette recherche R&D."))
      .toBe("Test Notebook × 2 used: 4 days removed, 1 remaining for this R&D project.");
  });
});
