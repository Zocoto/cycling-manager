import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PublicFooter } from "./public-footer";

describe("PublicFooter", () => {
  it("affiche la version administrée sans modifier le canal ni les archives", () => {
    const markup = renderToStaticMarkup(<PublicFooter activeVersion="1.2.3" />);
    expect(markup).toContain("Version 1.2.3 · Bêta");
    expect(markup).not.toContain("Version 0.9.1");
  });
  it("affiche la version courante et son canal de publication", () => {
    const markup = renderToStaticMarkup(<PublicFooter />);

    expect(markup).toContain("Version 0.9.1 · Bêta");
  });

  it("affiche les accès Discord et Instagram avec leurs logos", () => {
    const markup = renderToStaticMarkup(<PublicFooter />);

    expect(markup).toContain("https://discord.gg/EbupEFEQC8");
    expect(markup).toContain("Discord Cyclo Stratège");
    expect(markup).toContain("Rejoindre le serveur officiel");
    expect(markup).toContain("Actus &amp; entraide");
    expect(markup).not.toContain("Lien permanent");
    expect(markup).toContain('href="https://www.instagram.com/cyclostratege_jeu/"');
    expect(markup).toContain("@cyclostratege_jeu");
    expect(markup).toContain("/images/social/discord-symbol.svg");
    expect(markup).toContain("/images/social/instagram-glyph.svg");
    expect(markup.match(/target="_blank"/g)).toHaveLength(2);
    expect(markup.match(/rel="noreferrer"/g)).toHaveLength(2);
  });

  it("rend les documents légaux accessibles sur toutes les pages publiques", () => {
    const markup = renderToStaticMarkup(<PublicFooter />);

    expect(markup).toContain('href="/conditions-utilisation"');
    expect(markup).toContain('href="/confidentialite"');
    expect(markup).toContain('href="/mentions-legales"');
  });
});
