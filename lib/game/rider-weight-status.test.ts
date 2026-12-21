import { describe, expect, it } from "vitest";
import { getRiderWeightStatus, getRiderWeightStatusLabel } from "./rider-weight-status";
import {
  getRiderPhysiologyProfileModifier, getRiderPhysiologyTerrainModifier,
  getRiderWeightThreshold, lockRiderPhysiology, RIDER_PHYSIOLOGY_PROFILE_REFERENCE,
} from "./rider-physiology";
import type { RiderRatings } from "./rider-profile";

const ratings: RiderRatings = {
  mountain: 50, hills: 50, flat: 50, timeTrial: 50, cobbles: 50,
  sprint: 50, acceleration: 50, downhill: 50, endurance: 50,
  resistance: 50, recovery: 50, breakaway: 50, prologue: 50,
};
const climber = { ...ratings, mountain: 95 };

describe("sporting profile and weight across seasons", () => {
  it.each([
    [52, 53, 82, 77, 58, 65, 65, 70, 74, 70, 52],
    [54, 55, 85, 78, 63, 73, 73, 71, 76, 71, 54],
    [55, 56, 87, 81, 64, 73, 73, 73, 78, 73, 55],
  ])("keeps a rouleur's limits despite improving sprint and acceleration (MON %i)",
    (mountain, hills, flat, timeTrial, cobbles, sprint, acceleration, endurance, resistance, recovery, breakaway) => {
      const original = { ...ratings, mountain, hills, flat, timeTrial, cobbles, sprint, acceleration, endurance, resistance, recovery, breakaway };
      expect(getRiderWeightStatus({ heightCm: 183.5, weightKg: 75.9, ratings: original })).toMatchObject({
        profileLabel: "Rouleur", minimumWeightKg: 71.1, maximumWeightKg: 77.7,
        isOverweight: false, isUnderweight: false,
      });
    });

  it("preserves genuine excess after supplements on a puncheur", () => {
    const original = { ...ratings, mountain: 59, hills: 79, flat: 45, timeTrial: 70, cobbles: 70,
      sprint: 62, acceleration: 66, endurance: 47, resistance: 65, recovery: 70, breakaway: 74 };
    expect(getRiderWeightStatus({ heightCm: 180.6, weightKg: 73.3, ratings: original })).toMatchObject({
      profileLabel: "Puncheur", maximumWeightKg: 72.5, isOverweight: true, overweightPhase: "reduced_bonus",
    });
  });

  it("uses the balanced profile when no sporting specialty qualifies", () => {
    expect(getRiderWeightStatus({ heightCm: 177, weightKg: 68, ratings: { ...ratings, flat: 89 } }))
      .toMatchObject({ profileLabel: "Coureur équilibré", profile: "all_rounder", minimumWeightKg: null });
  });

  it("keeps both boundaries and race modifiers when the two specialties swap", () => {
    const a = { ...ratings, timeTrial: 81, sprint: 77 };
    const b = { ...ratings, timeTrial: 81, sprint: 82 };
    const body = { heightCm: 183.5, weightKg: 72, baselineWeightKg: 72, physiologyVersion: 1 };
    const boundaries = { minimumWeightKg: 71.1, maximumWeightKg: 82.5, isUnderweight: false, isOverweight: false };
    expect(getRiderWeightStatus({ ...body, ratings: a })).toMatchObject({ ...boundaries, profileLabel: "Rouleur / Sprinteur" });
    expect(getRiderWeightStatus({ ...body, ratings: b })).toMatchObject({ ...boundaries, profileLabel: "Sprinteur / Rouleur" });
    const locked = lockRiderPhysiology(body, a);
    expect(lockRiderPhysiology(locked, climber)).toBe(locked);
    const segment = { terrain: "flat", surface: "cobbles", averageGradientPct: 0, distanceKm: 3 } as const;
    for (const weightKg of [69, 72, 81, 85]) {
      for (const profileType of ["flat", "mountain", "time_trial", "cobbles"] as const) {
        expect(getRiderPhysiologyProfileModifier({ physiology: { ...locked, weightKg }, ratings: climber, profileType }))
          .toBe(getRiderPhysiologyProfileModifier({ physiology: { ...body, weightKg }, ratings: b, profileType }));
      }
      expect(getRiderPhysiologyTerrainModifier({ physiology: { ...locked, weightKg }, ratings: climber, segment }))
        .toBe(getRiderPhysiologyTerrainModifier({ physiology: { ...body, weightKg }, ratings: b, segment }));
    }
  });

  it("requires two power specialties for a lower limit and keeps compatible talents in either order", () => {
    for (const hills of [76, 81]) {
      const rider = { heightCm: 180, weightKg: 67, ratings: { ...ratings, hills, sprint: 80 } };
      expect(getRiderWeightStatus(rider)).toMatchObject({ minimumWeightKg: null, maximumWeightKg: 79.3 });
      expect(getRiderWeightStatus({ ...rider, weightKg: 82, abilityCodes: ["force_du_gabarit"] }))
        .toMatchObject({ activeWeightTalent: "force_du_gabarit", isOverweight: false });
      expect(getRiderWeightStatus({ ...rider, weightKg: 64, abilityCodes: ["plume_du_peloton"] }))
        .toMatchObject({ activeWeightTalent: "plume_du_peloton", isUnderweight: false });
    }
  });
});

describe("profile-specific sporting weight warning", () => {
  it.each([
    ["mountain", "climber", 170, 59], ["hills", "puncheur", 175, 66],
    ["timeTrial", "rouleur", 183, 74], ["cobbles", "northern_classics", 182, 76],
    ["sprint", "sprinter", 181, 77], ["breakaway", "breakaway", 176, 66],
  ] as const)("keeps reference %s riders below their own threshold", (key, profile, heightCm, weightKg) => {
    const status = getRiderWeightStatus({ heightCm, weightKg, ratings: { ...ratings, [key]: 95 } });
    expect(status?.profile).toBe(profile);
    expect(status?.isOverweight).toBe(false);
    expect(status!.maximumWeightKg).toBeGreaterThan(weightKg);
  });

  it("warns a climber but not a sprinter with identical height/weight", () => {
    expect(getRiderWeightStatus({ heightCm: 175, weightKg: 70, ratings: climber })?.isOverweight).toBe(true);
    expect(getRiderWeightStatus({ heightCm: 175, weightKg: 70, ratings: { ...ratings, sprint: 95 } })?.isOverweight).toBe(false);
  });

  it("scales the permitted weight with height and tests the real displayed boundary", () => {
    const status = getRiderWeightStatus({ heightCm: 170, weightKg: 59, ratings: climber })!;
    expect(status.maximumWeightKg).toBe(60.4);
    expect(getRiderWeightStatus({ heightCm: 170, weightKg: 60.4, ratings: climber })?.isOverweight).toBe(false);
    expect(getRiderWeightStatus({ heightCm: 170, weightKg: 60.5, ratings: climber })?.isOverweight).toBe(true);
    expect(getRiderWeightStatus({ heightCm: 180, weightKg: 60.5, ratings: climber })?.isOverweight).toBe(false);
    expect(getRiderWeightStatus({ heightCm: 180, weightKg: 59, ratings: climber })!.maximumWeightKg).toBeGreaterThan(status.maximumWeightKg);
  });

  it("clears the warning on weight loss and exposes the profile/threshold for explanation", () => {
    const status = getRiderWeightStatus({ heightCm: 170, weightKg: 61, ratings: climber })!;
    expect(getRiderWeightStatusLabel(status)).toContain("Surpoids pour le profil Grimpeur");
    expect(getRiderWeightStatusLabel(status)).toContain("60,4 kg");
    expect(getRiderWeightStatus({ heightCm: 170, weightKg: 60, ratings: climber })?.isOverweight).toBe(false);
  });

  it("does not invent alerts for missing, hidden or invalid data", () => {
    for (const heightCm of [null, Number.NaN, Number.POSITIVE_INFINITY, 0, 211]) {
      expect(getRiderWeightStatus({ heightCm, weightKg: 61, ratings: climber })).toBeNull();
    }
    for (const weightKg of [null, Number.NaN, 0, 121]) {
      expect(getRiderWeightStatus({ heightCm: 170, weightKg, ratings: climber })).toBeNull();
    }
    expect(getRiderWeightStatus({ heightCm: 170, weightKg: 61, ratings: null })).toBeNull();
    expect(getRiderWeightStatus({ heightCm: 170, weightKg: 61, ratings: { ...climber, mountain: Number.NaN } })).toBeNull();
  });

  it("distinguishes fading bonuses from penalties using the unrounded BMI", () => {
    const sprinter = { ...ratings, sprint: 95 };
    expect(getRiderWeightStatus({ heightCm: 180, weightKg: 79.3, ratings: sprinter })?.overweightPhase).toBe("none");
    const reduced = getRiderWeightStatus({ heightCm: 180, weightKg: 79.4, ratings: sprinter })!;
    expect(reduced.overweightPhase).toBe("reduced_bonus");
    expect(getRiderWeightStatusLabel(reduced)).toContain("bonus réduit");
    expect(getRiderWeightStatus({ heightCm: 180, weightKg: 85.8, ratings: sprinter })?.overweightPhase).toBe("reduced_bonus");
    const penalty = getRiderWeightStatus({ heightCm: 180, weightKg: 85.9, ratings: sprinter })!;
    expect(penalty.overweightPhase).toBe("penalty");
    expect(getRiderWeightStatusLabel(penalty)).toContain("malus sur pavés, plat/sprint et CLM");
  });

  it("suppresses a compatible heavy talent's alert until the bonus tapers", () => {
    const heightCm = 180;
    const sprinter = { ...ratings, sprint: 95 };
    const threshold = getRiderWeightThreshold("sprinter", heightCm).maximumBodyMassIndex;
    const status = (excess: number, abilityCodes: string[] = ["force_du_gabarit"], riderRatings = sprinter) =>
      getRiderWeightStatus({ heightCm, weightKg: (threshold + excess) * 1.8 ** 2, ratings: riderRatings, abilityCodes })!;
    expect(status(0).activeWeightTalent).toBeNull();
    expect(status(2.5, []).isOverweight).toBe(true);
    expect(status(2.5, ["force_du_gabarit"], climber).isOverweight).toBe(true);
    expect(status(2.5, ["plume_du_peloton"]).isOverweight).toBe(true);
    expect(status(3)).toMatchObject({ isOverweight: false, activeWeightTalent: "force_du_gabarit", overweightPhase: "none" });
    expect(getRiderWeightStatusLabel(status(3))).toContain("Force du gabarit actif");
    expect(status(3.1)).toMatchObject({ isOverweight: true, activeWeightTalent: null, overweightPhase: "talent_fade" });
    expect(getRiderWeightStatusLabel(status(3.1))).toContain("effet du talent réduit");
    expect(status(4.1)).toMatchObject({ isOverweight: true, activeWeightTalent: null, overweightPhase: "penalty" });
  });

  it("warns a light talent carrier only after the cap and leaves ordinary climbers unchanged", () => {
    const { heightCm, weightKg } = RIDER_PHYSIOLOGY_PROFILE_REFERENCE.climber;
    const status = (deficit: number, abilityCodes = ["plume_du_peloton"]) => getRiderWeightStatus({
      heightCm, weightKg: weightKg - deficit * (heightCm / 100) ** 2, ratings: climber, abilityCodes,
    })!;
    expect(status(0.9).activeWeightTalent).toBeNull();
    expect(status(2).activeWeightTalent).toBe("plume_du_peloton");
    expect(getRiderWeightStatusLabel(status(2))).toContain("Plume du peloton active");
    expect(status(3)).toMatchObject({ isUnderweight: false, activeWeightTalent: "plume_du_peloton" });
    expect(status(3.1)).toMatchObject({ isUnderweight: true, activeWeightTalent: null, minimumWeightKg: 50.4 });
    expect(status(3.1, []).isUnderweight).toBe(false);
  });
});
