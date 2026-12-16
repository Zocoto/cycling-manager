import { describe, expect, it } from "vitest";
import {
  getEquipmentRndRewardPreview, normalizeEquipmentRndRewardTargets, parseEquipmentRndRewardRequest,
  readEquipmentRndRewardReceipt, type EquipmentRndRewardRequest,
} from "./equipment-rnd-rewards";

const projectId = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";
const request: EquipmentRndRewardRequest = { rewardKey: "rnd-innovation-protocol", projectId, quantity: 2, requestId };
function selection() {
  const form = new FormData();
  for (const [key, value] of Object.entries(request)) form.set(key, String(value));
  return form;
}

describe("equipment R&D time rewards", () => {
  it("parses only an exact supported variant, integer quantity and one owned-project request", () => {
    expect(parseEquipmentRndRewardRequest(selection())).toEqual(request);
    for (const [key, value] of [["rewardKey", "precision-architect-tee"], ["projectId", "bad"], ["requestId", "bad"],
      ["quantity", "0"], ["quantity", "1.5"], ["quantity", "1e2"], ["quantity", "1001"], ["quantity", "2147483648"]]) {
      const form = selection(); form.set(key, value);
      expect(parseEquipmentRndRewardRequest(form)).toBeNull();
    }
    for (const key of ["rewardKey", "projectId", "requestId", "quantity"]) {
      const form = selection(); form.append(key, String(request[key as keyof EquipmentRndRewardRequest]));
      expect(parseEquipmentRndRewardRequest(form)).toBeNull();
    }
  });

  it("normalizes the lightweight target response, including one-day and due projects", () => {
    const target = { id: projectId, name: " Cadre d’essai ", engineerName: " Alice ", remainingDays: 1, completesGameDayIndex: 129 };
    expect(normalizeEquipmentRndRewardTargets({ projects: [target, target, { ...target, id: "bad" }] })).toEqual([
      { ...target, name: "Cadre d’essai", engineerName: "Alice" },
    ]);
    expect(normalizeEquipmentRndRewardTargets(null)).toEqual([]);
    expect(normalizeEquipmentRndRewardTargets({ projects: [{ ...target, remainingDays: 1.5 }, { ...target, remainingDays: -1 }] })).toEqual([]);
    expect(normalizeEquipmentRndRewardTargets({ projects: [{ ...target, remainingDays: 0 }] })[0].remainingDays).toBe(0);
  });

  it.each([0, 1])("never consumes an object or resolves a project with %i day remaining", (remaining) => {
    expect(getEquipmentRndRewardPreview("rnd-test-notebook", remaining, 10, 1)).toMatchObject({ maximumQuantity: 0, eligible: false, daysRemoved: 0 });
  });

  it("limits quantities to useful units and previews the true seven-day reduction", () => {
    expect(getEquipmentRndRewardPreview("rnd-innovation-protocol", 15, 20, 2)).toEqual({ maximumQuantity: 2, eligible: true, daysRemoved: 14, remainingDays: 1 });
    expect(getEquipmentRndRewardPreview("rnd-innovation-protocol", 9, 20, 2)).toEqual({ maximumQuantity: 2, eligible: true, daysRemoved: 8, remainingDays: 1 });
    expect(getEquipmentRndRewardPreview("rnd-innovation-protocol", 8, 20, 2)).toMatchObject({ maximumQuantity: 1, eligible: false, daysRemoved: 0 });
    expect(getEquipmentRndRewardPreview("rnd-test-notebook", 8, 2, 2)).toEqual({ maximumQuantity: 2, eligible: true, daysRemoved: 4, remainingDays: 4 });
    expect(getEquipmentRndRewardPreview("rnd-test-notebook", 8, 0, 1).eligible).toBe(false);
    expect(getEquipmentRndRewardPreview("rnd-test-notebook", 10000, 2000, 1001)).toMatchObject({ maximumQuantity: 1000, eligible: false });
  });

  it("trusts a receipt only for the same project, variant and quantity with a day left", () => {
    const receipt = { projectId, rewardKey: request.rewardKey, quantityApplied: 2, daysRemoved: 8, remainingDays: 1, alreadyApplied: false };
    expect(readEquipmentRndRewardReceipt(receipt, request)).toEqual(receipt);
    for (const change of [{ projectId: requestId }, { rewardKey: "rnd-test-notebook" }, { quantityApplied: 1 },
      { daysRemoved: 15 }, { daysRemoved: 0 }, { remainingDays: 0 }, { alreadyApplied: null }]) {
      expect(readEquipmentRndRewardReceipt({ ...receipt, ...change }, request)).toBeNull();
    }
  });
});
