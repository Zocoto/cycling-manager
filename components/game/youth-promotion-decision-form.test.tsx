import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { YouthPromotionDecisionForm } from "./youth-promotion-decision-form";

vi.mock("@/app/jeu/centre-de-formation/actions", () => ({
  setYouthRiderPromotionDecisionAction: vi.fn(),
}));

describe("YouthPromotionDecisionForm", () => {
  it("enregistre une décision de ne pas signer pour le bon junior", () => {
    const markup = renderToStaticMarkup(<YouthPromotionDecisionForm academyRiderId="junior-18" skipped={false} />);

    expect(markup).toContain('name="academyRiderId" value="junior-18"');
    expect(markup).toContain('name="skipPromotion" value="true"');
    expect(markup).toContain("Ne pas signer en fin de saison");
    expect(markup).toContain('type="submit"');
    expect(markup).not.toContain('name="age"');
    expect(markup).not.toContain("Signature pro non prévue");
  });

  it("montre la décision, autorise son annulation et conserve la vue des 18 ans", () => {
    const markup = renderToStaticMarkup(<YouthPromotionDecisionForm academyRiderId="junior-18" skipped preserveFinalYearFilter />);

    expect(markup).toContain('name="skipPromotion" value="false"');
    expect(markup).toContain('name="age" value="18"');
    expect(markup).toContain("Signature pro non prévue");
    expect(markup).toContain("Le junior poursuit sa saison à l’école. Vous pouvez encore le faire signer.");
    expect(markup).toContain("Réactiver le rappel de signature");
    expect(markup).toContain('aria-describedby="promotion-decision-junior-18"');
    expect(markup).not.toContain("Ne pas signer en fin de saison");
  });
});
