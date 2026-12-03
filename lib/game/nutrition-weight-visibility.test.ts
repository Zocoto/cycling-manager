import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const healthPage = readFileSync(
  join(process.cwd(), "app/jeu/centre-de-soin/page.tsx"),
  "utf8",
);
const nutritionEditor = readFileSync(
  join(
    process.cwd(),
    "components/game/nutrition-interventions-editor.tsx",
  ),
  "utf8",
);

describe("nutrition weight visibility", () => {
  it("transmet le bilan saisonnier déjà agrégé sans afficher une seconde perte par tisane", () => {
    expect(healthPage).toContain("<NutritionRiderWeightSummary");
    expect(healthPage).toContain("heightCm={rider.heightCm}");
    expect(healthPage).toContain("weightKg={rider.weightKg}");
    expect(healthPage).toContain("seasonWeightDeltaKg={rider.seasonWeightDeltaKg}");
    expect(healthPage).not.toContain("rider.seasonTeaWeightLossKg");
    expect(healthPage).toContain("riderWeightKg={rider.weightKg}");
  });

  it("annonce le risque et le gain de poids du complément sélectionné", () => {
    expect(nutritionEditor).toContain("Impact poids ·");
    expect(nutritionEditor).toContain("kg si déclenché");
    expect(nutritionEditor).toContain("getNutritionWeightGainRiskPct");
  });

  it("transmet le même statut de poids que l’assistant et conserve le retour depuis son alerte", () => {
    expect(healthPage).toContain("getRiderWeightStatus({");
    expect(healthPage).toContain("weightStatus={weightStatus}");
    expect(healthPage).toContain('id={`nutrition-rider-${rider.id}`}');
    const actions = readFileSync(join(process.cwd(), "app/jeu/centre-de-soin/actions.ts"), "utf8");
    expect(actions).toContain('revalidatePath("/jeu")');
  });

  it("garde les programmes de poids optionnels et dans la validation commune", () => {
    expect(healthPage).toContain("<NutritionWeightProgramFields");
    expect(nutritionEditor).toContain("<details");
    expect(nutritionEditor).toContain("tous les 5 jours, dans les deux sens");
    expect(nutritionEditor).toContain('name="weightPrograms"');
    expect(nutritionEditor).toContain("Tout valider");
    expect(healthPage).not.toContain("Programme d’affûtage · {rider.heightCm");
  });
});
