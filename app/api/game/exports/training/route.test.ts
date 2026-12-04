import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), loadData: vi.fn(), requestLocale: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/supabase/authenticated-user", () => ({ getAuthenticatedUser: mocks.auth }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLocale: mocks.requestLocale }));
vi.mock("@/services/team-training-export", () => ({ getTeamTrainingExport: mocks.loadData }));

import { GET } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ data: { user: { id: "current-ds" } }, error: null });
  mocks.requestLocale.mockResolvedValue("en");
});

describe("team training export route", () => {
  it("does not query the export for an unauthenticated request", async () => {
    mocks.auth.mockResolvedValue({ data: { user: null }, error: null });

    const response = await GET();
    expect(response.status).toBe(401);
    expect(mocks.loadData).not.toHaveBeenCalled();
  });

  it("exports only for the authenticated manager and prevents caching", async () => {
    const data = { title: "Training history", filename: "training", sheets: [] };
    mocks.loadData.mockResolvedValue(data);

    const response = await GET();
    expect(mocks.loadData).toHaveBeenCalledExactlyOnceWith("current-ds", "en");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual(data);
  });

  it("returns a private forbidden response for an account without a team", async () => {
    mocks.loadData.mockResolvedValue(null);

    const response = await GET();
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
