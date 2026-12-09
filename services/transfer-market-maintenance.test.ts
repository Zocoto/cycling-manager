import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
}));

import { runTransferMarketMaintenance } from "./transfer-market";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  mocks.rpc.mockResolvedValue({ data: 1, error: null });
  mocks.from.mockReturnValue({ select: mocks.select });
  mocks.select.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ maybeSingle: mocks.maybeSingle });
  mocks.maybeSingle.mockResolvedValue({ data: { id: "existing-batch" }, error: null });
});

afterEach(() => vi.useRealTimers());

describe("daily transfer market cron", () => {
  it.each(["2026-12-09T07:59:00Z", "2026-07-09T06:59:00Z"])("does no generation work before 09:00 Paris (%s)", async (at) => {
    vi.setSystemTime(new Date(at));
    const result = await runTransferMarketMaintenance();
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc.mock.calls).toEqual([
      ["settle_due_infrastructure_specializations"],
      ["settle_transfer_market"],
    ]);
    expect(result).toMatchObject({ settledListings: 1, generatedListings: 0, activatedSpecializations: 1 });
  });

  it.each(["2026-12-09T08:00:00Z", "2026-07-09T07:00:00Z"])("checks for today's batch at 09:00 Paris (%s)", async (at) => {
    vi.setSystemTime(new Date(at));
    const result = await runTransferMarketMaintenance();
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith("transfer_daily_batches");
    expect(mocks.eq).toHaveBeenCalledExactlyOnceWith("market_date", at.slice(0, 10));
    expect(result.generatedListings).toBe(0);
  });
});
