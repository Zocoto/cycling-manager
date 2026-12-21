import { describe, expect, it } from "vitest";
import { authLogFields } from "./log-fields";

describe("auth logging", () => {
  it("only keeps a provider code and HTTP status", () => {
    const error = Object.assign(new Error("user@example.test"), {
      code: "unexpected_failure", status: 500, details: "private details", hint: "private hint",
    });
    expect(authLogFields(error)).toEqual({ code: "unexpected_failure", status: 500 });
    expect(authLogFields({ code: "57014", message: "private" })).toEqual({ code: "57014", status: null });
  });

  it.each([
    null, undefined, "private failure", new Error("private failure"),
    { code: "user@example.test", status: "500" },
    { code: "error\nprivate", status: 400.5 },
    { code: "a".repeat(65), status: 999 },
    { code: { message: "private" }, status: 0 },
  ])("ignores unstructured or invalid errors %#", (value) => {
    expect(authLogFields(value)).toEqual({ code: "unknown", status: null });
  });
});
