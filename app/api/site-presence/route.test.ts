import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const { rpc, abortSignal, getClaims, hashPublicActivityClient } = vi.hoisted(() => ({
  rpc: vi.fn(), abortSignal: vi.fn(), getClaims: vi.fn(), hashPublicActivityClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getClaims } }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/security/public-activity-client", () => ({ hashPublicActivityClient }));
import { POST } from "./route";

function request(headers: Record<string, string> = {}) {
  return new NextRequest("https://cyclostratege.fr/api/site-presence", {
    method: "POST", headers: { origin: "https://cyclostratege.fr", "user-agent": "Mozilla/5.0", ...headers },
  });
}
describe("site presence endpoint", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getClaims.mockResolvedValue({ data: null, error: null });
    rpc.mockReturnValue({ abortSignal });
    abortSignal.mockResolvedValue({
      data: { total: 3, visitors: 1, players: [{ id: "a", name: "Paul" }, { id: "b", name: "Romain" }] },
      error: null,
    });
    hashPublicActivityClient.mockReturnValue("a".repeat(64));
  });
  it("counts visitors in the total and creates a private same-site browser cookie", async () => {
    const response = await POST(request());
    expect(await response.json()).toMatchObject({ total: 3, visitors: 1 });
    expect(response.headers.get("cache-control")).toBe("no-store");
    const cookie = response.cookies.get("cs-online-browser");
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(rpc).toHaveBeenCalledWith("record_protected_site_browser_presence", {
      p_browser_id: cookie?.value, p_auth_user_id: null, p_client_hash: "a".repeat(64),
    });
    expect(abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
  });
  it("reuses the browser cookie across pages and tabs", async () => {
    const browser = "12345678-1234-1234-1234-123456789abc";
    const user = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    getClaims.mockResolvedValue({ data: { claims: { sub: user } }, error: null });
    const response = await POST(request({ cookie: `cs-online-browser=${browser}`, "x-user-id": browser }));
    expect(rpc).toHaveBeenCalledWith("record_protected_site_browser_presence", {
      p_browser_id: browser, p_auth_user_id: user, p_client_hash: "a".repeat(64),
    });
    expect(response.headers.get("set-cookie")).toBeNull();
  });
  it("rejects cross-site activity and ignores crawlers", async () => {
    expect((await POST(request({ origin: "https://example.com" }))).status).toBe(403);
    expect((await POST(request({ "user-agent": "Googlebot" }))).status).toBe(204);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("reports temporary failure without inventing a zero count", async () => {
    abortSignal.mockResolvedValue({ error: { message: "unavailable" }, data: null });
    expect((await POST(request())).status).toBe(503);
  });
  it("explains the retry window without creating another cookie when quota is exhausted", async () => {
    abortSignal.mockResolvedValue({ error: null, data: null });
    const response = await POST(request());
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
