import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { translateUiText } from "@/lib/i18n/ui-translations";

import { DevelopmentPodiumProgressionBadge } from "./development-podium-progression-badge";
import {
  DevelopmentRaceStatus,
  DevelopmentResultRiderLink,
} from "./development-team-panel";

describe("DevelopmentPodiumProgressionBadge", () => {
  it("traduit le libellé top 10 dans le catalogue réellement utilisé par l’interface", () => {
    expect(translateUiText("Progression top 10")).toBe("Top 10 progression");
    expect(translateUiText("Progression podium")).toBe("Podium progression");
    expect(translateUiText("Victoire d’étape")).toBe("Stage win");
    expect(translateUiText("Podium d’étape")).toBe("Stage podium");
  });

  it.each([
    [2, "Victoire d’étape"],
    [null, "Progression podium"],
  ] as const)("associe la progression à son résultat (étape %s)", (stageNumber, label) => {
    const markup = renderToStaticMarkup(
      <DevelopmentPodiumProgressionBadge
        progression={{
          stageNumber,
          rank: 1,
          profileType: "mountain",
          primaryRatingKey: "mountain",
          ratingChanges: { mountain: 0.248 },
        }}
      />,
    );

    expect(markup).toContain(label);
    expect(markup).toContain("+0,248");
  });

  it.each([2, 3])("affiche le gain réel du podium d’étape à la place %i", (rank) => {
    const markup = renderToStaticMarkup(
      <DevelopmentPodiumProgressionBadge progression={{
        stageNumber: 2, rank, profileType: "hilly", primaryRatingKey: "hills",
        ratingChanges: { hills: rank === 2 ? 0.144 : 0.08 },
      }} />,
    );
    expect(markup).toContain("Podium d’étape");
    expect(markup).toContain(rank === 2 ? "+0,144" : "+0,08");
    expect(markup).toContain("VAL");
    expect(markup).not.toContain("Victoire d’étape");
    expect(markup).not.toContain("Progression top 10");
    expect(markup).not.toContain("MON");
  });

  it.each([4, 5, 6, 7, 8, 9, 10])("affiche le gain réel du top 10 final à la place %i", (rank) => {
    const markup = renderToStaticMarkup(
      <DevelopmentPodiumProgressionBadge
        progression={{
          stageNumber: null,
          rank,
          profileType: "mountain",
          primaryRatingKey: "mountain",
          ratingChanges: { mountain: 0.008 },
        }}
      />,
    );

    expect(markup).toContain("Progression top 10");
    expect(markup).toContain("+0,008");
    expect(markup).toContain("MON");
    expect(markup).not.toContain("Progression podium");
    expect(markup).not.toContain("Victoire d’étape");
    expect(markup).not.toContain("REC");
  });

  it.each([1, 2, 3])("conserve le libellé et les statistiques du podium final à la place %i", (rank) => {
    const markup = renderToStaticMarkup(
      <DevelopmentPodiumProgressionBadge
        progression={{
          stageNumber: null,
          rank,
          profileType: "mountain",
          primaryRatingKey: "mountain",
          ratingChanges: { mountain: 0.248, recovery: 0.045 },
        }}
      />,
    );

    expect(markup).toContain("Progression podium");
    expect(markup).toContain("+0,248");
    expect(markup).toContain("+0,045");
    expect(markup).not.toContain("Progression top 10");
  });

  it("n’annonce aucun gain de top 10 lorsque le relevé ne contient aucune progression", () => {
    const markup = renderToStaticMarkup(
      <DevelopmentPodiumProgressionBadge
        progression={{
          stageNumber: null,
          rank: 10,
          profileType: "mountain",
          primaryRatingKey: "mountain",
          ratingChanges: {},
        }}
      />,
    );

    expect(markup).toBe("");
  });
});

describe("DevelopmentResultRiderLink", () => {
  it("ouvre la fiche d’un junior adverse lorsqu’il est rattaché à une DevTeam", () => {
    const markup = renderToStaticMarkup(
      <DevelopmentResultRiderLink
        result={{
          academyRiderId: "4d317908-d942-4e1a-8d75-4f464ef7c49b",
          riderName: "Junior rival",
        }}
      />,
    );

    expect(markup).toContain(
      'href="/jeu/centre-de-formation/development/4d317908-d942-4e1a-8d75-4f464ef7c49b"',
    );
    expect(markup).toContain("Junior rival");
  });

  it("laisse les participants simulés sans fiche en simple texte", () => {
    const markup = renderToStaticMarkup(
      <DevelopmentResultRiderLink
        result={{ academyRiderId: null, riderName: "Junior simulé" }}
      />,
    );

    expect(markup).toBe("Junior simulé");
  });
});

describe("DevelopmentRaceStatus", () => {
  const cancelledRace = {
    status: "cancelled" as const,
    raceFormat: "one_day" as const,
    startDayNumber: 26,
    endDayNumber: 26,
    registration: null,
    canRegister: false,
  };

  it.each([
    ["CN junior", "national_road" as const],
    ["CC junior", "continental_road" as const],
    ["CM junior", "world_road" as const],
  ])("affiche une annulation explicite pour un %s", (_, competitionType) => {
    const markup = renderToStaticMarkup(
      <DevelopmentRaceStatus
        race={{ ...cancelledRace, competitionType }}
        registeredCount={0}
        currentDayNumber={28}
      />,
    );

    expect(markup).toContain("Épreuve annulée");
    expect(markup).not.toContain("Résultats en cours");
  });

  it("affiche immédiatement l’annulation, même avant la date de course", () => {
    const markup = renderToStaticMarkup(
      <DevelopmentRaceStatus
        race={{ ...cancelledRace, competitionType: "world_time_trial" }}
        registeredCount={0}
        currentDayNumber={10}
      />,
    );

    expect(markup).toContain("Épreuve annulée");
    expect(markup).not.toContain("Sélection fédérale");
  });
});
