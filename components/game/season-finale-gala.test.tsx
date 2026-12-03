import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SeasonFinaleGalaPresentation, SeasonFinaleGalaPrizes } from "./season-finale-gala-presentation";
import { SeasonFinaleGalaReplay } from "./season-finale-gala-replay";

describe("page du gala", () => {
  it("présente les résultats sans laisser d'inscription ni date future", () => {
    const html = renderToStaticMarkup(<SeasonFinaleGalaPresentation />);
    expect(html).toContain("Grand Gala de fin de saison");
    expect(html).toContain("Les résultats sont tombés");
    expect(html).toContain("Aucun effet sur la forme");
    expect(html).toContain("Ni argent, ni points de classement");
    expect(html).not.toContain("À confirmer");
    expect(html).toContain("hors-circuit");
    expect(html).toContain('href="#resultats-gala"');
    expect(html).toContain('href="#gains-gala"');
    expect(html.match(/<a /g)).toHaveLength(2);
    expect(html).not.toContain("Inscrire mon équipe");
    expect(html).not.toContain("<nav");
    expect(html).not.toContain("Clôture des inscriptions");
    expect(html).not.toContain("vendredi 9 octobre");
    expect(html).toContain("Identités de la saison prochaine");
  });
  it("conserve le parcours et les cinq lots dans un détail compact", () => {
    const html = renderToStaticMarkup(<SeasonFinaleGalaPrizes />);
    expect(html).toContain("Le parcours et les lots du gala");
    expect(html).toContain("205 km vallonnés");
    expect(html).toContain('stroke="#D2B46B"');
    expect(html).toContain("Gants de Gala");
    expect(html.match(/<article /g)).toHaveLength(5);
    expect(html).toContain("Même dotation dans chaque groupe");
    expect(html).not.toContain('<details open');
  });
  it("ne charge aucun lecteur tiers avant le clic et n'invente pas de vidéo", () => {
    const waiting = renderToStaticMarkup(<SeasonFinaleGalaReplay videoId={null} />);
    const ready = renderToStaticMarkup(<SeasonFinaleGalaReplay videoId="Abcdef123_-" />);
    expect(waiting).toContain("sera visible ici dès sa mise en ligne");
    expect(waiting).not.toContain("<iframe");
    expect(ready).toContain("Regarder la poule 1");
    expect(ready).not.toContain("<iframe");
  });
  it("distingue les deux lecteurs pour l'accessibilité", () => {
    const html = renderToStaticMarkup(<><SeasonFinaleGalaReplay videoId="tuP7RV3wkLM" groupNumber={1} /><SeasonFinaleGalaReplay videoId="oxUyuBcQ5aI" groupNumber={2} /></>);
    expect(html).toContain('id="gala-replay-1"');
    expect(html).toContain('id="gala-replay-2"');
    expect(html).toContain("Regarder la poule 2");
  });
});
