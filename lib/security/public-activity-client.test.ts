import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashPublicActivityClient } from "./public-activity-client";

describe("public activity client identity", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "isolated-test-key");
    vi.stubEnv("VERCEL", "1");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("separates quotas by trusted address and purpose without returning the address", () => {
    const headers = new Headers({ "x-vercel-forwarded-for": "2001:db8::1" });
    const hash = hashPublicActivityClient(headers, "presence");
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashPublicActivityClient(headers, "presence")).toBe(hash);
    expect(hashPublicActivityClient(headers, "web-vitals")).not.toBe(hash);
    expect(hashPublicActivityClient(new Headers({ "x-vercel-forwarded-for": "2001:db8::2" }), "presence")).not.toBe(hash);
  });

  it("shares a quota for missing or invalid trusted metadata", () => {
    const fallback = hashPublicActivityClient(new Headers(), "presence");
    expect(hashPublicActivityClient(new Headers({
      "x-vercel-forwarded-for": "192.0.2.1, 192.0.2.2",
      "x-forwarded-for": "192.0.2.3",
    }), "presence")).toBe(fallback);
    vi.stubEnv("VERCEL", undefined);
    expect(hashPublicActivityClient(new Headers({
      "x-vercel-forwarded-for": "192.0.2.4",
    }), "presence")).toBe(fallback);
  });

  it("uses a single Vercel-provided forwarded address when the preferred header is absent", () => {
    const primary = new Headers({ "x-vercel-forwarded-for": "192.0.2.1" });
    const fallback = new Headers({ "x-forwarded-for": "192.0.2.1" });
    expect(hashPublicActivityClient(fallback, "presence")).toBe(hashPublicActivityClient(primary, "presence"));
    expect(hashPublicActivityClient(new Headers({
      "x-forwarded-for": "192.0.2.1, 192.0.2.2",
    }), "presence")).toBe(hashPublicActivityClient(new Headers(), "presence"));
  });
});
