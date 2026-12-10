import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LocaleProvider } from "@/components/i18n/locale-provider";
import type { RiderRatings } from "@/lib/game/rider-profile";
import type { DevelopmentRider } from "@/services/development-team";
import { DevelopmentRaceRatingSort } from "./development-race-rating-sort";

function renderOptions(locale: "fr" | "en") {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale={locale}>
      <DevelopmentRaceRatingSort riders={[]}>
        {() => null}
      </DevelopmentRaceRatingSort>
    </LocaleProvider>,
  );

  return [...markup.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)<\/option>/g)]
    .map(([, value, label]) => ({ value, label }));
}

describe("DevelopmentRaceRatingSort", () => {
  it("puts the highest overall level first when opening a selection", () => {
    const ratings: RiderRatings = {
      mountain: 60, hills: 60, flat: 60, cobbles: 60, timeTrial: 60, sprint: 60,
      endurance: 60, recovery: 60, resistance: 60, breakaway: 60,
      acceleration: 60, downhill: 60, prologue: 60,
    };
    const riders = [
      { id: "weaker", firstName: "Anne", lastName: "Aubert", ratings },
      { id: "stronger", firstName: "Zoé", lastName: "Zola", ratings: { ...ratings, resistance: 80 } },
    ] as DevelopmentRider[];
    const markup = renderToStaticMarkup(
      <LocaleProvider initialLocale="fr">
        <DevelopmentRaceRatingSort riders={riders}>
          {(rider) => <span key={rider.id} data-rider-id={rider.id} />}
        </DevelopmentRaceRatingSort>
      </LocaleProvider>,
    );

    expect(markup).toContain('value="overall" selected');
    expect([...markup.matchAll(/data-rider-id="([^"]+)"/g)].map(([, id]) => id))
      .toEqual(["stronger", "weaker"]);
    expect(riders.map(({ id }) => id)).toEqual(["weaker", "stronger"]);
  });

  it("keeps French rating labels and submitted sort values unchanged", () => {
    expect(renderOptions("fr")).toEqual([
      { value: "overall", label: "Niveau global" },
      { value: "roster", label: "Ordre de l’effectif" },
      { value: "mountain", label: "Montagne (MON)" },
      { value: "hills", label: "Vallon (VAL)" },
      { value: "recovery", label: "Récupération (REC)" },
      { value: "endurance", label: "Endurance (END)" },
      { value: "resistance", label: "Résistance (RES)" },
      { value: "breakaway", label: "Baroudeur (BAR)" },
      { value: "downhill", label: "Descente (DES)" },
      { value: "acceleration", label: "Accélération (ACC)" },
      { value: "sprint", label: "Sprint (SPR)" },
      { value: "flat", label: "Plaine (PLA)" },
      { value: "cobbles", label: "Pavés (PAV)" },
      { value: "prologue", label: "Prologue (PRO)" },
      { value: "timeTrial", label: "Contre-la-montre (CLM)" },
    ]);
  });

  it("renders the canonical English rating labels without changing sorting values", () => {
    const frenchOptions = renderOptions("fr");
    const englishOptions = renderOptions("en");
    expect(englishOptions.map((option) => option.value))
      .toEqual(frenchOptions.map((option) => option.value));
    expect(englishOptions[0]).toEqual({ value: "overall", label: "Overall rating" });
    expect(englishOptions.slice(2).map((option) => option.label)).toEqual([
      "Mountain (MO)", "Hills (HIL)", "Recovery (REC)", "Stamina (STA)",
      "Resistance (RES)", "Fighter (FTR)", "Downhill (DH)",
      "Acceleration (ACC)", "Sprint (SP)", "Flat (FL)", "Cobblestones (COB)",
      "Prologue (PRL)", "Time Trial (TT)",
    ]);
  });
});
