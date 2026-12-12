import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { translateUiText } from "./ui-translations";

describe("contract release English copy", () => {
  it.each([
    ["Bon de sortie", "Contract Release Voucher"],
    ["Choisir une personne", "Choose a person"],
    ["Coureur pro", "Professional rider"],
    ["Licencier sans frais", "Dismiss without costs"],
    ["Utiliser un autre Bon de sortie", "Use another Contract Release Voucher"],
    ["Ce licenciement est déjà gratuit. Conservez votre Bon de sortie et utilisez le licenciement habituel.", "This dismissal is already free. Keep your Contract Release Voucher and use the usual dismissal option."],
  ])("translates %s", (source, expected) => {
    expect(translateUiText(source)).toBe(expected);
  });
  it("preserves the selected person's name in confirmation and success notices", () => {
    expect(translateUiText("Je confirme le licenciement définitif de Erik Van Dijk et l’utilisation d’un Bon de sortie."))
      .toBe("I confirm the permanent dismissal of Erik Van Dijk and the use of one Contract Release Voucher.");
    expect(translateUiText("Bon de sortie utilisé : Alex Martin a été libéré sans indemnité de licenciement."))
      .toBe("Contract Release Voucher used: Alex Martin was released without dismissal compensation.");
  });
  it("translates each backend eligibility reason, including messages outside the JSX scanner", () => {
    const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261212163041_add_free_contract_release_consumable.sql"), "utf8");
    const reasons = [...sql.matchAll(/return '([^']+)';/g)].map((match) => match[1]);
    expect(reasons.length).toBeGreaterThan(5);
    for (const reason of reasons) expect(translateUiText(reason)).not.toBe(reason);
  });
});
