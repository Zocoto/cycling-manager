import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DirectTransferOffer } from "@/services/transfer-market";

vi.mock("@/components/ui/app-link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/app/jeu/transferts/actions", () => ({ cancelDirectTransferOfferAction: vi.fn() }));
import { SentDirectTransferOffers } from "./sent-direct-transfer-offers";

const returnPath = "/jeu/transferts?onglet=offres&vue=envoyees";
const offer: DirectTransferOffer = {
  id: "pending-offer", amount: 5000, salaryPerSeason: 9000, currency: "EUR", status: "pending",
  createdAt: "2026-12-03T12:00:00Z", respondedAt: null, buyerTeamId: "my-team", buyerTeamName: "Notre équipe",
  sellerTeamId: "seller", sellerTeamName: "Équipe destinataire",
  rider: { id: "target", firstName: "Paul", lastName: "Recrue", overall: 60 }, offeredRider: null,
};
const render = (offers: DirectTransferOffer[]) => renderToStaticMarkup(<SentDirectTransferOffers offers={offers} teamId="my-team" returnPath={returnPath} />);

describe("sent direct transfer offers", () => {
  it("keeps an empty outbox clear without presenting a withdrawal action", () => {
    const html = render([]);
    expect(html).toContain("Aucune offre envoyée en attente");
    expect(html).not.toContain("<form");
  });

  it("shows a cash offer from the buyer's perspective and sends only the offer ID and safe return path", () => {
    const html = render([offer]);
    expect(html).toContain("Équipe destinataire");
    expect(html).toContain('href="/jeu/coureurs/target"');
    expect(html).toContain("Paul Recrue");
    expect(html).toContain("Indemnité proposée");
    expect(html).toContain("Salaire à votre charge");
    expect(html).toContain("5 000");
    expect(html).toContain("9 000");
    expect(html).toContain("Arrivée à l’acceptation");
    expect(html).toContain('name="offerId" value="pending-offer"');
    expect(html).toContain('name="returnPath" value="/jeu/transferts?onglet=offres&amp;vue=envoyees"');
    expect(html).toContain("Retirer mon offre");
    expect(html).not.toContain('name="riderId"');
    expect(html).not.toContain("Indemnité reçue");
    expect(html).not.toContain("Coureur que vous proposez");
  });

  it.each([null, 6])("shows the supplied rider and both salaries for an exchange, timing=%s", effectiveSeasonYear => {
    const html = render([{ ...offer, amount: 0, effectiveSeasonYear, offeredRider: { id: "offered", firstName: "Jean", lastName: "Sortant", overall: 65, salaryPerSeason: 12000 } }]);
    expect(html).toContain("0 €");
    expect(html).toContain("Coureur que vous proposez");
    expect(html).toContain("Jean Sortant");
    expect(html).toContain('href="/jeu/coureurs/offered"');
    expect(html).toContain("Salaire repris par l’autre équipe");
    expect(html).toContain("12 000");
    expect(html).toContain("9 000");
    expect(html).toContain("Retirer mon offre");
    expect(html).not.toContain("Vous recevez également");
    if (effectiveSeasonYear) {
      expect(html).toContain("Début de la saison 6");
      expect(html).not.toContain("Arrivée à l’acceptation");
      expect(html).not.toContain("Transfert programmé");
    }
  });

  it("never presents cancellation for another team's offers or already answered agreements", () => {
    const html = render([
      offer,
      { ...offer, id: "foreign", buyerTeamId: "other-team", rider: { ...offer.rider, lastName: "Étranger" } },
      ...(["accepted", "rejected", "cancelled"] as const).map(status => ({ ...offer, id: status, status, rider: { ...offer.rider, lastName: status } })),
    ]);
    expect(html.match(/<form\b/g)).toHaveLength(1);
    expect(html).toContain('name="offerId" value="pending-offer"');
    for (const id of ["foreign", "accepted", "rejected", "cancelled"]) expect(html).not.toContain(`name="offerId" value="${id}"`);
    expect(render([{ ...offer, status: "accepted" }])).toContain("Aucune offre envoyée en attente");
  });
});
