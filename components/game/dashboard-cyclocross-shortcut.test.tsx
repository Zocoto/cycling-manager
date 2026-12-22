import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DashboardCyclocrossShortcut } from "./dashboard-cyclocross-shortcut";

vi.mock("@/lib/game/cyclocross-access", () => ({
  canAccessCyclocross: (id: string) => id === "pilot",
}));

describe("Raccourci cyclo-cross du bureau", () => {
  it("n’ajoute aucun contenu pour les comptes hors test", () => {
    expect(renderToStaticMarkup(<DashboardCyclocrossShortcut userId="other" />)).toBe("");
  });

  it("ouvre directement la rubrique privée sans préchargement", () => {
    const link = DashboardCyclocrossShortcut({ userId: "pilot" });
    expect(link?.props.prefetch).toBe(false);
    const html = renderToStaticMarkup(link);
    expect(html).toContain('href="/jeu/cyclocross"');
    expect(html).toContain("Cyclo-cross");
  });
});
