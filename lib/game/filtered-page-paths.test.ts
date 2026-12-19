import { describe, expect, it } from "vitest";

import {
  buildInventoryReturnPath,
  buildObjectivesReturnPath,
  buildStaffMarketReturnPath,
  buildTransferMarketReturnPath,
  sanitizeInventoryReturnPath,
  sanitizeObjectivesReturnPath,
  sanitizeStaffMarketReturnPath,
  sanitizeTransferMarketReturnPath,
  withPageFeedback,
} from "@/lib/game/filtered-page-paths";

describe("filtered page return paths", () => {
  it("conserve séparément les pages de recherche et de shortlist", () => {
    const path = "/jeu/transferts?onglet=libres&pays=FR&page=3&vue=shortlist&pageShortlist=2";
    expect(buildTransferMarketReturnPath("libres", {
      country: "FR", page: 3, riderView: "shortlist", shortlistPage: 2,
    })).toBe(path);
    expect(sanitizeTransferMarketReturnPath(path + "&erreur=ancienne")).toBe(path);
    expect(buildTransferMarketReturnPath("libres", {
      country: "FR", page: 3, riderView: "search", shortlistPage: 2,
    })).toBe("/jeu/transferts?onglet=libres&pays=FR&page=3");
    expect(sanitizeTransferMarketReturnPath("/jeu/transferts?onglet=offres&vue=shortlist&pageShortlist=2"))
      .toBe("/jeu/transferts?onglet=offres");
  });

  it("conserve tous les filtres valides du marché des transferts", () => {
    const path = buildTransferMarketReturnPath("libres", {
      contractStatus: "contracted",
      profile: "Grimpeur",
      country: "fr",
      minimumAge: 20,
      maximumAge: 27,
      minimumPotentialSteps: 6,
      rating: "mountain",
      minimumRating: 70,
      page: 3,
    });

    expect(path).toBe(
      "/jeu/transferts?onglet=libres&contrat=contracted&profil=Grimpeur&pays=FR&ageMin=20&ageMax=27&potentielMin=6&stat=mountain&statMin=70&page=3",
    );
    expect(sanitizeTransferMarketReturnPath(`${path}&succes=ancien`)).toBe(path);
  });

  it("conserve l'onglet des offres directes sans paramètres parasites", () => {
    expect(buildTransferMarketReturnPath("offres")).toBe(
      "/jeu/transferts?onglet=offres",
    );
    expect(
      sanitizeTransferMarketReturnPath(
        "/jeu/transferts?onglet=offres&profil=Grimpeur&erreur=ancienne",
      ),
    ).toBe("/jeu/transferts?onglet=offres");
  });

  it("revient aux offres envoyées sans transporter un autre onglet ou une destination externe", () => {
    const sent = "/jeu/transferts?onglet=offres&vue=envoyees";
    expect(buildTransferMarketReturnPath("offres", { offerView: "sent" })).toBe(sent);
    expect(sanitizeTransferMarketReturnPath(`${sent}&succes=ancien&redirect=https://example.com`)).toBe(sent);
    expect(sanitizeTransferMarketReturnPath("/jeu/transferts?onglet=offres&vue=inconnue")).toBe("/jeu/transferts?onglet=offres");
    expect(buildTransferMarketReturnPath("directeurs", { offerView: "sent" })).toBe("/jeu/transferts?onglet=directeurs");
    expect(sanitizeTransferMarketReturnPath("https://example.com/jeu/transferts?onglet=offres&vue=envoyees")).toBe("/jeu/transferts?onglet=quotidiennes");
  });

  it("ne transporte aucun filtre vers une autre page", () => {
    expect(
      sanitizeTransferMarketReturnPath(
        "/jeu/staff?onglet=marche&metier=trainer",
      ),
    ).toBe("/jeu/transferts?onglet=quotidiennes");
    expect(
      sanitizeStaffMarketReturnPath(
        "//example.com/jeu/staff?onglet=marche&niveau=5",
      ),
    ).toBe("/jeu/staff?onglet=marche");
  });

  it("conserve les filtres du staff après un recrutement", () => {
    const path = buildStaffMarketReturnPath({
      role: "trainer",
      minimumLevel: 4,
      countryCode: "be",
      trainerSpecialty: "mountain",
    });

    expect(path).toBe(
      "/jeu/staff?onglet=marche&metier=trainer&niveau=4&pays=BE&specialite=mountain",
    );
    expect(
      sanitizeStaffMarketReturnPath(
        `${path}&recherche=Martin&erreur=ancienne`,
      ),
    ).toBe(path);
  });

  it("conserve les filtres des objectifs et leur ancre", () => {
    const path = buildObjectivesReturnPath({
      type: "secondary",
      status: "completed",
      group: "equipment",
    });

    expect(path).toBe(
      "/jeu/objectifs?type=secondary&statut=completed&groupe=equipment#objectives-list",
    );
    expect(sanitizeObjectivesReturnPath(path)).toBe(path);
  });

  it("conserve la sélection staff issue d’une alerte après une action", () => {
    const listingId = "d26b943a-10d7-49ba-9674-1feb2a58ad2f";
    const path = buildStaffMarketReturnPath({ listingId, alertMatchesOnly: true });
    expect(path).toBe(`/jeu/staff?onglet=marche&profil=${listingId}`);
    expect(sanitizeStaffMarketReturnPath(`${path}&succes=ancien`)).toBe(path);
    expect(sanitizeStaffMarketReturnPath("/jeu/staff?onglet=marche&alertes=1&profil=invalid"))
      .toBe("/jeu/staff?onglet=marche&alertes=1");
  });

  it("conserve uniquement la catégorie active de l’inventaire", () => {
    const path = buildInventoryReturnPath("potential_boost");

    expect(path).toBe("/jeu/inventaire?categorie=potential_boost");
    expect(
      sanitizeInventoryReturnPath(`${path}&erreur=ancienne&inconnu=1`),
    ).toBe(path);
  });

  it("ajoute le retour utilisateur sans effacer les filtres ni l’ancre", () => {
    expect(
      withPageFeedback(
        "/jeu/objectifs?statut=completed#objectives-list",
        "succes",
        "Récompense récupérée",
      ),
    ).toBe(
      "/jeu/objectifs?statut=completed&succes=R%C3%A9compense+r%C3%A9cup%C3%A9r%C3%A9e#objectives-list",
    );
  });
});
