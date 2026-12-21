import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type {
  DailyRewardInventoryItem,
  DailyRewardRider,
} from "@/lib/game/daily-rewards";

import { DailyRewardTargetFields, InjuryCareQuantityFields } from "./daily-reward-target-fields";

const rider = {
  id: "11111111-1111-4111-8111-111111111111",
  firstName: "Erik",
  lastName: "Van Dijk",
  name: "Erik Van Dijk",
  countryName: "Pays-Bas",
  form: 82,
  experienceDays: 137,
  potentialSteps: 7,
  ratings: {
    mountain: 74,
    hills: 71,
    flat: 66,
    time_trial: 62,
    cobbles: 58,
    sprint: 49,
    acceleration: 77,
    downhill: 70,
    endurance: 73,
    resistance: 69,
    recovery: 68,
    breakaway: 72,
    prologue: 61,
  },
  abilityCodes: ["panache"],
} satisfies DailyRewardRider;

describe("DailyRewardTargetFields", () => {
  it("ne propose que les cibles du passeport validées par le serveur", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={buildItem("naturalization")}
        riders={[
          { ...rider, canNaturalizeWithPassport: true },
          { ...rider, id: "same-country", name: "Déjà belge", canNaturalizeWithPassport: false },
          { ...rider, id: "champion", name: "Ancien champion", canNaturalizeWithPassport: false },
          { ...rider, id: "unknown", name: "Éligibilité inconnue" },
        ]}
        abilities={[]}
      />,
    );
    expect(markup).toContain("Erik Van Dijk · Nationalité Pays-Bas");
    expect(markup).not.toContain("Déjà belge");
    expect(markup).not.toContain("Ancien champion");
    expect(markup).not.toContain("Éligibilité inconnue");
    expect(markup).not.toMatch(/name="riderId"[^>]*disabled=""/);
  });

  it("désactive le passeport si aucun coureur ne peut être naturalisé", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields item={buildItem("naturalization")} riders={[rider]} abilities={[]} />,
    );
    expect(markup).toContain("Aucun coureur éligible à la naturalisation");
    expect(markup).toMatch(/name="riderId"[^>]*disabled=""/);
    expect(markup).not.toContain("Erik Van Dijk");
  });

  it("affiche la forme courante directement dans la liste des coureurs", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={buildItem("form_boost")}
        riders={[rider]}
        abilities={[]}
      />
    );

    expect(markup).toContain("Erik Van Dijk · Forme 82/100");
  });

  it("demande un coureur et affiche son moral pour un bonus de moral", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={buildItem("morale_boost")}
        riders={[{ ...rider, morale: 64 }]}
        abilities={[]}
      />
    );

    expect(markup).toContain("Erik Van Dijk · Moral 64/100");
    expect(markup).toMatch(/name="riderId"[^>]*required=""/);
  });

  it("permet de choisir le coureur et montre son caractère avant le tirage", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={buildItem("personality_reroll")}
        riders={[{ ...rider, personalityKey: "assidu" }]}
        abilities={[]}
      />,
    );
    expect(markup).toContain("Erik Van Dijk · Caractère Assidu");
    expect(markup).toMatch(/name="riderId"[^>]*required=""/);
    expect(markup).not.toContain("Choisir une capacité");
  });

  it("demande la statistique avant d'activer la liste des coureurs", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={buildItem("rating_boost")}
        riders={[rider]}
        abilities={[]}
      />
    );

    expect(markup).toContain("Choisir une statistique");
    expect(markup).toContain("Choisir d’abord une statistique");
    expect(markup).toMatch(/name="riderId"[^>]*disabled=""/);
  });

  it("explique le plafond de la Cellule haute performance et autorise plusieurs exemplaires", () => {
    const item = buildItem("rating_boost");
    item.key = "high-performance-cell";
    item.quantity = 3;
    item.payload = {
      amount: 2,
      statScope: "primary",
      maximumRating: 80,
    };
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={item}
        riders={[rider]}
        abilities={[]}
      />,
    );

    expect(markup).toContain(
      "Applicable uniquement si le bonus complet ne porte pas la statistique au-delà de 80.",
    );
    expect(markup).toMatch(/<input(?=[^>]*name="quantity")(?=[^>]*max="3")/);
  });

  it("signale la statistique bloquée dès la liste des notes", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={{ ...buildItem("rating_boost"), quantity: 3 }}
        riders={[{ ...rider, ratings: { ...rider.ratings, acceleration: 90, downhill: 89 } }]}
        abilities={[]}
      />,
    );

    expect(markup).toMatch(/<option(?=[^>]*value="acceleration")(?=[^>]*disabled)[^>]*>[^<]+Bonus indisponible<\/option>/);
    expect(markup).toMatch(/<option(?![^>]*disabled)[^>]*value="downhill"/);
    expect(markup).toContain("Les bonus d’objet peuvent porter une note jusqu’à 90.");
    expect(markup).toMatch(/<input(?=[^>]*name="quantity")(?=[^>]*max="3")/);
  });

  it("applique le plafond de 80 à un cadeau +2 sans plafond explicite et permet le cumul", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={{ ...buildItem("rating_boost"), payload: { amount: 2, statScope: "secondary" }, quantity: 3 }}
        riders={[{ ...rider, ratings: { ...rider.ratings, acceleration: 79, downhill: 78 } }]}
        abilities={[]}
      />,
    );

    expect(markup).toMatch(/<option(?=[^>]*value="acceleration")(?=[^>]*disabled)[^>]*>[^<]+Bonus indisponible<\/option>/);
    expect(markup).toMatch(/<option(?![^>]*disabled)[^>]*value="downhill"/);
    expect(markup).toContain("Applicable uniquement si le bonus complet ne porte pas la statistique au-delà de 80.");
    expect(markup).toMatch(/<input(?=[^>]*name="quantity")(?=[^>]*type="number")/);
  });

  it("demande la capacité avant de comparer les coureurs", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={buildItem("special_ability")}
        riders={[rider]}
        abilities={[
          { code: "panache", name: "Panache", effectSummary: "Audace" },
        ]}
      />
    );

    expect(markup).toContain("Choisir une capacité");
    expect(markup).toContain("Panache · Augmente fortement les chances");
    expect(markup).toContain("contre-attaques audacieuses");
    expect(markup).not.toContain("Panache · Audace");
    expect(markup).toContain("Choisir d’abord une capacité");
  });

  it("rappelle le diagnostic et la durée restante pour un objet de soin", () => {
    const markup = renderToStaticMarkup(
      <DailyRewardTargetFields
        item={buildItem("injury_care")}
        riders={[
          {
            ...rider,
            injury: {
              id: "injury-1",
              diagnosisCode: "rib_fracture",
              label: "Fracture des côtes",
              remainingHours: 30,
              expectedRecoveryAt: "2026-08-28T12:00:00Z",
              canShorten: true,
            },
          },
        ]}
        abilities={[]}
      />
    );

    expect(markup).toContain("Coureur blessé");
    expect(markup).toContain(
      "Erik Van Dijk · Fracture des côtes · 1 j 6 h restantes",
    );
    expect(markup).not.toContain('name="injuryId"');
    expect(markup).not.toContain('name="quantity"');
  });
});

describe("soins dans l’inventaire et les récompenses", () => {
  const injury = {
    id: "injury-1", diagnosisCode: "rib_fracture", label: "Fracture des côtes",
    remainingHours: 30, expectedRecoveryAt: "2026-08-28T12:00:00Z", canShorten: true,
  };
  it.each([
    [2, 10, 10, 2],
    [6, 8, 5, 6],
    [12, 8, 3, 12],
    [24, 8, 2, 24],
    [48, 8, 1, 30],
  ])("associe la blessure et plafonne les soins de %i h à la quantité utile", (recoveryHours, stock, maximum, reduction) => {
    const markup = renderToStaticMarkup(
      <InjuryCareQuantityFields injury={injury} recoveryHours={recoveryHours} stock={stock} />,
    );
    expect(markup).toContain('name="injuryId" value="injury-1"');
    expect(markup.match(/name="quantity"/g)).toHaveLength(1);
    expect(markup).toMatch(new RegExp(`<input(?=[^>]*name="quantity")(?=[^>]*max="${maximum}")(?=[^>]*min="1")`));
    expect(markup).toContain(`Jusqu’à ${reduction} h de convalescence en moins.`);
  });
  it.each([
    { ...injury, canShorten: false },
    { ...injury, diagnosisCode: "fatigue_exhaustion" },
    { ...injury, remainingHours: 0 },
  ])("ne cible pas une blessure terminée ou à durée fixe", (target) => {
    expect(renderToStaticMarkup(
      <InjuryCareQuantityFields injury={target} recoveryHours={2} stock={3} />,
    )).toBe("");
  });
});

function buildItem(
  effectKind: DailyRewardInventoryItem["effectKind"]
): DailyRewardInventoryItem {
  return {
    id: "inventory-1",
    quantity: 1,
    key: "reward-1",
    name: "Cadeau",
    description: "",
    effectSummary: "",
    importance: 4,
    effectKind,
    iconKey: "gift",
    payload: { statScope: "secondary" },
    acquiredAt: "2026-08-08T00:00:00Z",
    expiresAfterGameYear: 2027,
  };
}
