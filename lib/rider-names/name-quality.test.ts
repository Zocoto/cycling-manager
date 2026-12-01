import { describe, expect, it } from "vitest";
import {
  GENERATED_NAME_PLACEHOLDERS,
  isPlaceholderGeneratedName,
  isUsableGeneratedName,
} from "./name-quality.mjs";
import { validateStringList } from "../../scripts/validate-rider-names.mjs";

describe("generated person name quality", () => {
  it.each(GENERATED_NAME_PLACEHOLDERS)("rejects the exact technical placeholder %s", value => {
    expect(isPlaceholderGeneratedName(value)).toBe(true);
    expect(isUsableGeneratedName(value)).toBe(false);
  });

  it("rejects case, compatibility and whitespace variants", () => {
    for (const value of [" UNKNOWN ", "\tUndefined\n", "Ｕｎｋｎｏｗｎ", "No   Name", "N/A"]) {
      expect(isUsableGeneratedName(value), value).toBe(false);
    }
  });

  it.each(["Na", "Nan", "Ali", "Fakhreddine", "Nguyễn", "Jean-Luc", "O’Connor", "Nadir", "Ann"])(
    "preserves the valid name %s instead of banning substrings", value => {
      expect(isPlaceholderGeneratedName(value)).toBe(false);
      expect(isUsableGeneratedName(value)).toBe(true);
    },
  );

  it.each([null, undefined, 7, "", "  ", "Rider42", "???", "<script>", "A".repeat(43)])(
    "rejects malformed or empty name input %s", value => {
      expect(isUsableGeneratedName(value)).toBe(false);
    },
  );
});

describe("name catalogue command validation", () => {
  it("reports an alphabetic placeholder that passes basic text-shape checks", () => {
    const errors: string[] = [];
    validateStringList({ values: ["Ali", "Unknown", "Fakhreddine"], fieldName: "firstNames",
      profileCode: "synthetic", minimumCount: 3, errors });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("générique(s) interdite(s)");
    expect(errors[0]).toContain("Unknown");
  });

  it("applies the same placeholder protection to surnames without rejecting Na or Nan", () => {
    const errors: string[] = [];
    validateStringList({ values: ["Na", "Nan", "Undefined"], fieldName: "lastNames",
      profileCode: "synthetic", minimumCount: 3, errors });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Undefined");
    expect(errors[0]).not.toContain("Na,");
  });
});
