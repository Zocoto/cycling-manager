import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { RaceCalendarEdition } from "@/lib/game/race-calendar";

import { RaceRewardDetails } from "./race-reward-details";

function buildEdition(
  overrides: Partial<RaceCalendarEdition> = {}
): RaceCalendarEdition {
  return {
    categoryCode: "elite",
    categoryName: "Elite",
    competitionType: "standard",
    raceFormat: "stage_race",
    stages: Array.from({ length: 8 }, (_, index) => ({
      id: `stage-${index + 1}`,
    })),
    ...overrides,
  } as RaceCalendarEdition;
}

describe("RaceRewardDetails", () => {
  it.each(["continental_championship", "world_championship", "nations_cup"] as const)("précise les bénéficiaires des gains de %s", (competitionType) => {
    const markup = renderToStaticMarkup(<RaceRewardDetails gameYear={5} edition={buildEdition({ competitionType, name: "Sélection nationale", raceFormat: "one_day", stages: [] })} />);
    expect(markup).toContain("club du coureur au départ");
    expect(markup).toContain("l’expérience et la réputation au DS");
    expect(markup).toContain("Aucun point UCI attribué.");
    if (competitionType === "nations_cup") expect(markup).toContain("distincts des points UCI");
  });

  it.each(["world_championship", "continental_championship"] as const)("supprime les points UCI du barème %s et explique la règle", (competitionType) => {
    const markup = renderToStaticMarkup(<RaceRewardDetails gameYear={4} edition={buildEdition({ competitionType, name: "Championnat", raceFormat: "one_day", stages: [] })} />);
    expect(markup).toContain("Aucun point UCI attribué.");
    expect(markup).not.toContain("pts UCI");
    expect(markup).toContain(competitionType === "world_championship" ? "60\u202f000 €" : "24\u202f000 €");
    expect(markup).toContain("XP");
  });

  it.each(["Jeux quadriennaux · Course en ligne", "Jeux quadriennaux · Contre-la-montre"])("affiche les primes des clubs et de la fédération pour %s", (name) => {
    const markup = renderToStaticMarkup(<RaceRewardDetails gameYear={4} edition={buildEdition({ name, competitionType: "nations_cup", raceFormat: "one_day", stages: [] })} />);
    expect(markup).toContain("500\u202f000 €");
    expect(markup).toContain("300\u202f000 €");
    expect(markup).toContain("200\u202f000 €");
    expect(markup).toContain("41e et suivants");
    expect(markup).toContain("Fédération du vainqueur");
    expect(markup).toContain("versée une seule fois");
    expect(markup).not.toContain("XP");
    expect(markup).not.toContain("Chaque étape");
    expect(markup).toContain("Aucun point UCI attribué.");
    expect(markup).not.toContain("pts UCI");
  });
  it("ne change pas les dotations de la Coupe des nations ordinaire", () => {
    const markup = renderToStaticMarkup(<RaceRewardDetails gameYear={4} edition={buildEdition({ name: "Coupe des nations · Vallons", competitionType: "nations_cup", raceFormat: "one_day", stages: [] })} />);
    expect(markup).toContain("12\u202f000 €");
    expect(markup).not.toContain("500\u202f000 €");
    expect(markup).not.toContain("Fédération du vainqueur");
  });
  it("affiche le barème Nations Cup S6 et la prime de tous les classés sans changer le barème CN", () => {
    const edition = buildEdition({ name: "Nations Cup · Vallons", competitionType: "nations_cup", raceFormat: "one_day", stages: [] });
    const markup = renderToStaticMarkup(<RaceRewardDetails gameYear={6} edition={edition} />);
    expect(markup).toContain("30\u202f000 €");
    expect(markup).toContain("225 XP");
    expect(markup).toContain("21e et suivants");
    expect(markup).toContain("500 €");
    expect(markup).not.toContain("pts UCI");
    expect(renderToStaticMarkup(<RaceRewardDetails gameYear={5} edition={edition} />)).toContain("12\u202f000 €");
    expect(renderToStaticMarkup(<RaceRewardDetails gameYear={6} edition={{ ...edition, competitionType: "national_road" }} />)).toContain("12\u202f000 €");
  });
  it("reprend le bareme complet d'un grand tour Elite", () => {
    const markup = renderToStaticMarkup(
      <RaceRewardDetails edition={buildEdition()} gameYear={3} />
    );

    expect(markup).toContain("Grand tour");
    expect(markup).toContain("120\u202f000 €");
    expect(markup).toContain("1\u202f200 pts UCI");
    expect(markup).toContain("Chaque étape");
    expect(markup).toContain("12\u202f000 €");
    expect(markup).toContain("Classement annexe remporté");
    expect(markup).toContain("20\u202f000 €");
    expect(markup).toContain("GPM ou sprint intermédiaire");
    expect(markup).toContain("750 €");
  });

  it("affiche le bareme specifique des championnats sans points UCI", () => {
    const markup = renderToStaticMarkup(
      <RaceRewardDetails
        gameYear={3}
        edition={buildEdition({
          categoryCode: "national",
          categoryName: "Championnat national",
          competitionType: "national_road",
          raceFormat: "one_day",
          stages: [],
        })}
      />
    );

    expect(markup).toContain("Championnat");
    expect(markup).toContain("10\u202f000 €");
    expect(markup).toContain("125 XP");
    expect(markup).not.toContain("pts UCI");
    expect(markup).not.toContain("Chaque étape");
  });

  it("précise le règlement collectif lorsqu'un tour contient un TTT", () => {
    const markup = renderToStaticMarkup(
      <RaceRewardDetails
        gameYear={3}
        edition={buildEdition({
          stages: [
            {
              id: "stage-ttt",
              stageType: "team_time_trial",
              departureAt: "2026-09-01T14:00:00+02:00",
            } as RaceCalendarEdition["stages"][number],
          ],
        })}
      />
    );

    expect(markup).toContain("rang équipe en TTT");
    expect(markup).toContain(
      "la place et tous les gains du barème sont attribués une seule fois à l’équipe"
    );
  });

  it("affiche automatiquement le barème élargi lorsque la saison 4 commence", () => {
    const markup = renderToStaticMarkup(
      <RaceRewardDetails
        gameYear={4}
        edition={buildEdition({
          categoryCode: "national",
          categoryName: "Nationale",
          raceFormat: "one_day",
          stages: [],
        })}
      />,
    );

    expect(markup).toContain("11e–15e");
    expect(markup).toContain("150 €");
    expect(markup).toContain("8 XP");
    expect(markup).toContain("16e–20e");
    expect(markup).toContain("75 €");
  });
});
