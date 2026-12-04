import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LocaleProvider } from "@/components/i18n/locale-provider";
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
  it("keeps French rating labels and submitted sort values unchanged", () => {
    expect(renderOptions("fr")).toEqual([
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
    expect(englishOptions.slice(1).map((option) => option.label)).toEqual([
      "Mountain (MO)", "Hills (HIL)", "Recovery (REC)", "Stamina (STA)",
      "Resistance (RES)", "Fighter (FTR)", "Downhill (DH)",
      "Acceleration (ACC)", "Sprint (SP)", "Flat (FL)", "Cobblestones (COB)",
      "Prologue (PRL)", "Time Trial (TT)",
    ]);
  });
});
