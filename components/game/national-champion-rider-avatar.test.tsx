import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createContinentalChampionRiderJersey, createNationalChampionRiderJersey, createWorldChampionRiderJersey } from "@/lib/rider-jersey";
import { normalizeNationalJerseyDraft } from "@/lib/game/national-jersey-preview";
import { RiderAvatar } from "./rider-avatar";

describe("maillot distinctif habituel sur tous les portraits", () => {
  it.each(["detailed", "compact"] as const)("recadre le haut du design national en mode %s sans l’écraser", (renderMode) => {
    const markup = renderToStaticMarkup(<RiderAvatar profileKey={null} seed={42} renderMode={renderMode}
      jersey={createNationalChampionRiderJersey({ countryCode: "NE", championshipType: "road", nationalDesign: normalizeNationalJerseyDraft({ baseColor: "#123456" }) })} />);
    expect(markup).toContain('data-avatar-jersey-viewport="upper-body"');
    expect(markup).toContain('viewBox="0 6 120 42.5"');
    expect(markup).toContain('preserveAspectRatio="xMidYMid meet"');
    expect(markup).not.toContain('preserveAspectRatio="none"');
    expect(markup).not.toContain("/images/gala/champion-jerseys/");
  });
  it.each(["detailed", "compact"] as const)("garde le drapeau du champion national sans design personnalisé en mode %s", (renderMode) => {
    const markup = renderToStaticMarkup(<RiderAvatar profileKey={null} seed={42} renderMode={renderMode}
      jersey={createNationalChampionRiderJersey({ countryCode: "FR", championshipType: "road" })} />);
    expect(markup).toContain('data-national-champion-flag="fr"');
    expect(markup).toContain('href="/images/flags/4x3/fr.svg"');
    expect(markup).not.toContain("/images/gala/champion-jerseys/");
  });
  it("conserve les motifs monde et continent dans les petits aperçus compacts", () => {
    const world = renderToStaticMarkup(<RiderAvatar profileKey={null} seed={42} renderMode="compact" jersey={createWorldChampionRiderJersey({ championshipType: "road" })} />);
    expect(world).toContain("#F2C94C");
    expect(world).toContain("#16834A");
    const continental = renderToStaticMarkup(<RiderAvatar profileKey={null} seed={42} renderMode="compact" jersey={createContinentalChampionRiderJersey({ continentCode: "europe", championshipType: "road" })} />);
    expect(continental).toContain('data-continental-champion="europe"');
    expect(continental).toContain("#FFCC00");
  });
});
