import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), maintenance: vi.fn() }));
vi.mock("@/lib/security/cron-authorization", () => ({ isAuthorizedCronRequest: mocks.authorize }));
vi.mock("@/services/transfer-market", () => ({ runTransferMarketMaintenance: mocks.maintenance }));

import { GET } from "./route";

const request = new Request("https://example.test/api/cron/transfer-market");
const idle = { settledListings: 0, generatedListings: 0, activatedSpecializations: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.authorize.mockReturnValue(true);
});

afterEach(() => vi.restoreAllMocks());

describe("transfer cron logging", () => {
  it("keeps the normal response and omits idle log events", async () => {
    mocks.maintenance.mockResolvedValue(idle);
    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject(idle);
    expect(console.info).not.toHaveBeenCalled();
  });

  it.each(["settledListings", "generatedListings", "activatedSpecializations"])("logs actual work on %s", async (field) => {
    const result = { ...idle, [field]: 1 };
    mocks.maintenance.mockResolvedValue(result);
    expect((await GET(request)).status).toBe(200);
    expect(console.info).toHaveBeenCalledWith("transfer_market_maintenance_completed", result);
  });

  it("preserves authentication and error reporting", async () => {
    mocks.authorize.mockReturnValueOnce(false);
    expect((await GET(request)).status).toBe(401);
    expect(mocks.maintenance).not.toHaveBeenCalled();
    mocks.maintenance.mockRejectedValue(new Error("unavailable"));
    expect((await GET(request)).status).toBe(500);
    expect(console.error).toHaveBeenCalledOnce();
  });
});
