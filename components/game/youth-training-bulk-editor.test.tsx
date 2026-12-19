import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  YouthTrainingBulkEditor,
  YouthTrainingSettingsFields,
} from "@/components/game/youth-training-bulk-editor";

vi.mock("@/app/jeu/centre-de-formation/actions", () => ({
  dismissYouthRidersBulkAction: vi.fn(),
  saveYouthTrainingSettingsBulkAction: vi.fn(),
}));

describe("YouthTrainingSettingsFields", () => {
  it.each([
    ["northern_classics", "Classiques du Nord · Pavés", "PAV / RES / PLA"],
    ["stage_racer", "Coureur de tour", "REC / END / CLM"],
  ] as const)("affiche les statistiques et les poids du profil junior %s sélectionné", (trainingPriority, label, stats) => {
    const markup = renderToStaticMarkup(
      <YouthTrainingBulkEditor
        initialSettings={[
          {
            academyRiderId: "academy-rider-1",
            trainingMode: "automatic",
            trainingPriority,
          },
        ]}
      >
        <YouthTrainingSettingsFields
          academyRiderId="academy-rider-1"
          pendingTrainingMode={null}
        />
      </YouthTrainingBulkEditor>,
    );

    expect(markup).toContain(`value="${trainingPriority}" selected="">${label} · ${stats}</option>`);
    expect(markup).toContain(
      `aria-label="Répartition du gain pour le profil ${label}"`,
    );
    expect(markup).toContain("Gain prioritaire");
    expect(markup).toContain("Gain secondaire");
    expect(markup).toContain("Gain d’entretien");
    expect(markup).toContain("55 %");
  });
});
