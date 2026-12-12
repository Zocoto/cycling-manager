import { describe, expect, it } from "vitest";
import { normalizeContractReleaseTargets, parseContractReleaseRequest } from "./contract-release";

const target = "11111111-1111-4111-8111-111111111111";
const request = "22222222-2222-4222-8222-222222222222";

function selection() {
  const form = new FormData();
  for (const [key, value] of Object.entries({ targetType: "staff", targetId: target, requestId: request, confirmation: "release", quantity: "1" })) form.set(key, value);
  return form;
}

describe("contract release requests and targets", () => {
  it("requires one named person, one item and explicit confirmation", () => {
    expect(parseContractReleaseRequest(selection())).toEqual({ targetType: "staff", targetId: target, requestId: request });
    for (const field of ["targetType", "targetId", "requestId", "confirmation", "quantity"]) {
      const missing = selection(); missing.delete(field);
      expect(parseContractReleaseRequest(missing)).toBeNull();
      const duplicate = selection(); duplicate.append(field, String(duplicate.get(field)));
      expect(parseContractReleaseRequest(duplicate)).toBeNull();
    }
    for (const [field, value] of [["targetType", "all"], ["quantity", "2"], ["targetId", "invalid"], ["confirmation", "yes"]]) {
      const form = selection(); form.set(field, value);
      expect(parseContractReleaseRequest(form)).toBeNull();
    }
  });

  it("includes five-star staff and preserves backend eligibility restrictions", () => {
    expect(normalizeContractReleaseTargets({
      staffMembers: [{ id: target, name: "Alex Martin", role: "trainer", level: 5, eligible: true, reason: null }],
      riders: [{ id: request, name: "Erik Van Dijk", eligible: false, reason: "Rupture déjà gratuite" }, { id: "bad", name: "Other", eligible: true }],
    })).toEqual({
      staffMembers: [{ id: target, name: "Alex Martin", roleLabel: "Entraîneur", level: 5, eligible: true, reason: null }],
      riders: [{ id: request, name: "Erik Van Dijk", eligible: false, reason: "Rupture déjà gratuite" }],
    });
    expect(normalizeContractReleaseTargets(null)).toEqual({ riders: [], staffMembers: [] });
  });
});
