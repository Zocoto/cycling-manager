import { describe, expect, it } from "vitest";
import { translateUiText } from "./ui-translations";

describe("season calendar dates in English", () => {
  it.each([
    ["La fenêtre de sponsoring ouvrira au jour 28.", "Sponsorship negotiations open on day 28."],
    ["Négociations ouvertes au jour 28", "Negotiations open on day 28"],
    ["Les propositions pour Saison 8 apparaîtront au J28.", "Offers for Season 8 will appear on day 28."],
    ["La négociation du sponsor secondaire ouvre au jour 28.", "Secondary sponsorship negotiations open on day 28."],
    ["Le choix du prochain maillot et la renégociation des objectifs ouvriront au jour 28.", "You can choose your next jersey and renegotiate your objectives from day 28."],
    ["Le grand rendez-vous mondial · J24", "The world's greatest event · J24"],
  ])("retains the calendar day in %s", (source, expected) => {
    expect(translateUiText(source)).toBe(expected);
  });
});
