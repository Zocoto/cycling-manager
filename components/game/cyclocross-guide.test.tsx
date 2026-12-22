import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { claimCxGuide, CxGuide } from "./cyclocross-guide";

describe("Guide du cyclocross", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("laisse le bouton disponible en solo et en direct sans consommer le premier affichage côté serveur", () => {
    const storage = { getItem: vi.fn(), setItem: vi.fn() };
    vi.stubGlobal("localStorage", storage);
    for (const live of [false, true]) {
      const html = renderToStaticMarkup(<CxGuide teamId="hydration" live={live} />);
      expect(html).toContain("Guide");
      expect(html).not.toContain("Suivant");
    }
    expect(storage.getItem).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(claimCxGuide("hydration")).toBe(true);
  });

  it("mémorise le premier affichage par équipe et respecte un guide déjà vu sur ce navigateur", () => {
    const values = new Map([["cx:guide:v2:previous", "1"]]);
    vi.stubGlobal("localStorage", { getItem: values.get.bind(values), setItem: values.set.bind(values) });
    expect(claimCxGuide("previous")).toBe(false);
    expect(claimCxGuide("first")).toBe(true);
    expect(claimCxGuide("first")).toBe(false);
    expect(values.get("cx:guide:v2:first")).toBe("1");
    expect(claimCxGuide("second")).toBe(true);
  });

  it("présente les commandes individuelles aux équipes qui ont vu le guide précédent", () => {
    const values = new Map([["cx:guide:v1:returning", "1"]]);
    vi.stubGlobal("localStorage", { getItem: values.get.bind(values), setItem: values.set.bind(values) });
    expect(claimCxGuide("returning")).toBe(true);
    expect(values.get("cx:guide:v2:returning")).toBe("1");
    expect(claimCxGuide("returning")).toBe(false);
  });

  it.each(["getItem", "setItem"])("reste utilisable lorsque le navigateur refuse %s", method => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: vi.fn(),
      [method]: () => { throw new Error("storage blocked"); },
    });
    expect(claimCxGuide(method)).toBe(true);
    expect(claimCxGuide(method)).toBe(false);
  });
});
