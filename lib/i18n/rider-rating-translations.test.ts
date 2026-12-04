import { describe, expect, it } from "vitest";

import { translateUiText } from "@/lib/i18n/ui-translations";

describe("rider rating translations", () => {
  it("translates the registration range and sort direction controls", () => {
    expect(translateUiText("Sélectionnez 7 à 8 coureurs")).toBe("Select 7 to 8 riders");
    expect(translateUiText("↑ Moins de JDC d’abord")).toBe("↑ Fewest race days first");
    expect(translateUiText("↓ Plus de JDC d’abord")).toBe("↓ Most race days first");
    expect(translateUiText("↑ Plus faibles d’abord")).toBe("↑ Lowest ratings first");
    expect(translateUiText("↓ Meilleurs d’abord")).toBe("↓ Highest ratings first");
  });
  it.each([
    ["Baroudeur (BAR)", "Fighter (FTR)"],
    ["Vallons (VAL)", "Hills (HIL)"],
    ["Montagne (MON)", "Mountain (MO)"],
    ["Plaine (PLA)", "Flat (FL)"],
    ["Contre-la-montre (CLM)", "Time trial (TT)"],
    ["Pavés (PAV)", "Cobbles (COB)"],
    ["Sprint (SPR)", "Sprint (SP)"],
  ])("localises the full rating option %s", (source, target) => {
    expect(translateUiText(source)).toBe(target);
  });

  it.each([
    ["· BAR", "· FTR"], ["· VAL", "· HIL"],
    ["· CLM", "· TT"], ["· PLA", "· FL"],
    ["· SPR", "· SP"], ["· PAV", "· COB"],
    ["ans · MON", "years · MO"],
  ])("localises the rating summary fragment %s", (source, target) => {
    expect(translateUiText(` ${source} `)).toBe(` ${target} `);
  });

  it("translates the full compact summary without changing any rider value", () => {
    expect(translateUiText("21 ans · MON 63 · VAL 62 · PLA 68 · CLM 54 · PAV 72 · SPR 66 · BAR 70"))
      .toBe("21 years · MO 63 · HIL 62 · FL 68 · TT 54 · COB 72 · SP 66 · FTR 70");
  });

  it.each([
    ["MON", "MO"], ["VAL", "HIL"], ["PLA", "FL"],
    ["CLM", "TT"], ["PAV", "COB"], ["SPR", "SP"],
    ["ACC", "ACC"], ["DES", "DH"], ["END", "STA"],
    ["RES", "RES"], ["REC", "REC"], ["BAR", "FTR"], ["PRO", "PRL"],
  ])("keeps the canonical standalone abbreviation for %s", (source, target) => {
    expect(translateUiText(source)).toBe(target);
  });

  it("preserves names which happen to contain rating abbreviations", () => {
    for (const name of ["MON BAR", "BAR Racing", "PRO Cycles", "PEDALE DES COLS", "VC DES ALPES"]) {
      expect(translateUiText(name)).toBe(name);
    }
    expect(translateUiText("Que représente cette victoire de MON BAR pour PRO Racing ?"))
      .toBe("What does MON BAR's victory mean for PRO Racing?");
    expect(translateUiText("Maillot officiel de VC DES ALPES"))
      .toBe("VC DES ALPES's official jersey");
    expect(translateUiText("Baroudeur")).toBe("Breakaway specialist");
  });
});
