import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getRiderWeightStatus } from "@/lib/game/rider-weight-status";
import type { RiderRatings } from "@/lib/game/rider-profile";
import { NutritionRiderWeightSummary } from "./nutrition-rider-weight-summary";

const ratings: RiderRatings = {
  mountain: 50, hills: 50, flat: 50, timeTrial: 50, cobbles: 50,
  sprint: 50, acceleration: 50, downhill: 50, endurance: 50,
  resistance: 50, recovery: 50, breakaway: 50, prologue: 50,
};

function render(
  heightCm: number | null,
  weightKg: number | null,
  seasonWeightDeltaKg: number,
  profile: RiderRatings = ratings,
  abilityCodes?: string[],
) {
  const weightStatus = getRiderWeightStatus({ heightCm, weightKg, ratings: profile, abilityCodes });
  return renderToStaticMarkup(<NutritionRiderWeightSummary {...{ heightCm, weightKg, seasonWeightDeltaKg, weightStatus }} />);
}

describe("nutrition seasonal weight summary", () => {
  it("shows one signed seasonal balance without splitting or adding consumable losses", () => {
    const markup = render(170, 61, -2.6, { ...ratings, mountain: 95 });
    expect(markup.match(/data-nutrition-weight-balance/g)).toHaveLength(1);
    expect(markup).toContain("Balance sur la saison :");
    expect(markup).toContain("−2,6 kg");
    expect(markup).not.toContain("Tisane");
    expect(render(170, 59, 0.6, { ...ratings, mountain: 95 })).toContain("+0,6 kg");
    expect(render(170, 59, -0, { ...ratings, mountain: 95 })).toContain("±0,0 kg");
  });

  it("uses the game's actual upper boundary and a rounded quantity to lose", () => {
    const profile = { ...ratings, mountain: 95 };
    const markup = render(170, 61, 0, profile);
    expect(markup).toContain("Surpoids");
    expect(markup).toContain("≤ 60,4 kg");
    expect(markup).toContain("0,6 kg");
    expect(markup).toContain("à perdre");
    const healthy = render(170, 60.4, 0, profile);
    expect(healthy).toContain(">Grimpeur<");
    expect(healthy).toContain("≤ 60,4 kg");
    expect(healthy).not.toContain("data-nutrition-weight-target");
  });

  it("uses the game's lower boundary for powerful profiles without inventing one for climbers", () => {
    const profile = { ...ratings, sprint: 95 };
    const status = getRiderWeightStatus({ heightCm: 181, weightKg: 73, ratings: profile })!;
    expect(status.minimumWeightKg).toBe(73.8);
    const markup = render(181, 73, -1.2, profile);
    expect(markup).toContain("Sous-poids");
    expect(markup).toContain("73,8–80,2 kg");
    expect(markup).toContain("0,8 kg");
    expect(markup).toContain("à prendre");
    expect(render(181, 73.8, 0, profile)).not.toContain("data-nutrition-weight-target");
    expect(render(170, 50, 0, { ...ratings, mountain: 95 })).not.toContain("data-nutrition-weight-target");
  });

  it("shows a single range even without an alert and preserves it when the two specialties swap", () => {
    const first = render(181, 73, 0, { ...ratings, timeTrial: 82, sprint: 81 });
    const second = render(181, 73, 0, { ...ratings, timeTrial: 81, sprint: 82 });
    expect(first).toContain(">Rouleur / Sprinteur<");
    expect(second).toContain(">Sprinteur / Rouleur<");
    for (const markup of [first, second]) {
      expect(markup.match(/69,2–80,2 kg/g)).toHaveLength(1);
      expect(markup).toContain("data-nutrition-weight-range");
      expect(markup).not.toContain("data-nutrition-weight-target");
      expect(markup).not.toContain("Sous-poids");
    }
  });

  it("shows only an upper limit if one specialty has no minimum, including balanced riders", () => {
    const mixed = render(181, 63, 0, { ...ratings, hills: 82, sprint: 81 });
    expect(mixed).toContain(">Puncheur / Sprinteur<");
    expect(mixed).toContain("≤ 80,2 kg");
    expect(mixed).not.toContain("Sous-poids");
    const balanced = render(177, 68, 0);
    expect(balanced).toContain(">Coureur équilibré<");
    expect(balanced).toContain("≤ 70,5 kg");
  });

  it("does not show missing measurements or a fabricated target", () => {
    expect(render(null, null, 0)).toBe("");
    const heightOnly = render(180, null, -1);
    expect(heightOnly).toContain("Taille 180 cm");
    expect(heightOnly).not.toContain("data-nutrition-weight-balance");
    expect(heightOnly).not.toContain("data-nutrition-weight-target");
    expect(heightOnly).not.toContain("data-nutrition-weight-range");
    const weightOnly = render(null, 70, 0);
    expect(weightOnly).toContain("Poids 70,0 kg");
    expect(weightOnly).not.toContain("data-nutrition-weight-target");
    expect(weightOnly).not.toContain("data-nutrition-weight-range");
  });

  it.each([
    ["force_du_gabarit", "Force du gabarit", { ...ratings, sprint: 95 }, 75, 83, "Surpoids"],
    ["plume_du_peloton", "Plume du peloton", { ...ratings, mountain: 95 }, 54, 49, "Sous-poids"],
  ] as const)("shows %s at its protected weight and a target beyond that range", (abilityCode, name, profile, protectedWeight, extremeWeight, warning) => {
    const protectedMarkup = render(170, protectedWeight, -1.2, profile, [abilityCode]);
    expect(protectedMarkup).toContain(`<span>${name}</span>`);
    expect(protectedMarkup).toContain("−1,2 kg");
    expect(protectedMarkup).not.toContain(warning);
    expect(protectedMarkup).not.toContain("data-nutrition-weight-target");

    const extremeMarkup = render(170, extremeWeight, -1.2, profile, [abilityCode]);
    expect(extremeMarkup).toContain(warning);
    expect(extremeMarkup).toContain("data-nutrition-weight-target");
    expect(extremeMarkup).not.toContain(`<span>${name}</span>`);
  });
});
