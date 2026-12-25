import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import northAfrica from "@/data/rider-names/north_africa.json";
import { isUsableGeneratedName } from "./name-quality.mjs";

const random = vi.hoisted(() => ({ state: 47 }));
vi.mock("node:crypto", () => ({ randomInt: (minimum: number, maximum: number) => {
  random.state = (Math.imul(random.state, 1_664_525) + 1_013_904_223) >>> 0;
  return minimum + random.state % (maximum - minimum);
} }));

beforeEach(() => { vi.resetModules(); random.state = 47; });
afterEach(() => { vi.doUnmock("@/data/rider-names/north_africa.json"); });

describe("generated rider identity boundaries", () => {
  it("draws the largest distinct batch from the corrected North African pools without a placeholder", async () => {
    const { generateRiderIdentities } = await import("./generate-rider-identities");
    const count = Math.min(northAfrica.firstNames.length, northAfrica.lastNames.length);
    const generated = generateRiderIdentities("north_africa", count);
    expect(generated).toHaveLength(count);
    expect(generated.every(identity => isUsableGeneratedName(identity.first_name) && isUsableGeneratedName(identity.last_name))).toBe(true);
    expect(new Set(generated.map(identity => identity.first_name)).size).toBe(count);
    expect(new Set(generated.map(identity => identity.avatar_seed)).size).toBe(count);
    expect(northAfrica.firstNames.length).toBeGreaterThanOrEqual(400);
    expect(northAfrica.firstNames).toContain("Fakhreddine");
    expect(northAfrica.firstNames).not.toContain("Unknown");
  });

  it("keeps valid identities stable for the same random sequence across representative profiles", async () => {
    const { generateRiderIdentities } = await import("./generate-rider-identities");
    for (const profile of ["north_africa", "china", "laos", "france", "belgium_national"]) {
      random.state = 8_741;
      const first = generateRiderIdentities(profile, 7);
      random.state = 8_741;
      const second = generateRiderIdentities(profile, 7);
      expect(second, profile).toEqual(first);
      expect(first.every(identity => isUsableGeneratedName(identity.first_name) && isUsableGeneratedName(identity.last_name))).toBe(true);
    }
  });

  it.each([
    ["firstNames", "Unknown"], ["firstNames", "undefined"], ["firstNames", "N/A"],
    ["lastNames", "Unknown"], ["lastNames", "Null"], ["lastNames", "??"],
  ])("rejects a contaminated %s pool before drawing an identity (%s)", async (field, invalid) => {
    vi.doMock("@/data/rider-names/north_africa.json", () => ({ default: {
      ...northAfrica, [field]: [...northAfrica[field as "firstNames" | "lastNames"].slice(0, -1), invalid],
    } }));
    const { generateRiderIdentities } = await import("./generate-rider-identities");
    const before = random.state;
    expect(() => generateRiderIdentities("north_africa", 1)).toThrow("La bibliothèque de noms contient une valeur invalide.");
    expect(random.state).toBe(before);
  });

  it("rejects object prototype keys as unsupported profiles", async () => {
    const { generateRiderIdentities, hasRiderNameLibrary } = await import("./generate-rider-identities");
    for (const profile of ["constructor", "toString", "__proto__"]) {
      expect(hasRiderNameLibrary(profile)).toBe(false);
      expect(() => generateRiderIdentities(profile, 1)).toThrow("introuvable");
    }
  });
});
