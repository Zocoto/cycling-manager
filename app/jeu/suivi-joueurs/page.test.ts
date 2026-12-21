import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  claims: vi.fn(),
  role: vi.fn(),
  attendance: vi.fn(),
  admin: vi.fn(),
  listUsers: vi.fn(),
  header: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(`redirect:${url}`); },
  notFound: () => { throw new Error("not-found"); },
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getClaims: mocks.claims },
    rpc(name: string) {
      if (name === "get_current_user_game_role") return { abortSignal: mocks.role };
      if (name === "record_current_sporting_director_attendance") return mocks.attendance();
      throw new Error("Unexpected RPC");
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: mocks.admin }));
vi.mock("@/lib/game/private-admin-access", () => ({
  canAccessPrivateAdmin: (email: string) => email === "owner@example.test",
}));
vi.mock("@/services/game-header-data", () => ({ getGameHeaderData: mocks.header }));
vi.mock("@/components/game/game-header", () => ({ GameHeader: () => null }));
vi.mock("@/components/game/back-to-office-link", () => ({ BackToOfficeLink: () => null }));
vi.mock("@/components/ui/app-link", () => ({ default: () => null }));

import Page from "./page";

const render = () => Page({ searchParams: Promise.resolve({ periode: "7" }) });
const user = { sub: "current-user", email: "owner@example.test" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.claims.mockResolvedValue({ data: { claims: user }, error: null });
  mocks.role.mockResolvedValue({ data: "owner", error: null });
  mocks.attendance.mockResolvedValue({ error: null });
  mocks.header.mockResolvedValue({ displayName: "Owner", teamSponsorVisual: null });
  mocks.listUsers.mockResolvedValue({ data: { users: [] }, error: null });
  mocks.admin.mockReturnValue({
    auth: { admin: { listUsers: mocks.listUsers } },
    from: () => ({
      select: () => ({
        returns: async () => ({ data: [], error: null }),
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
      }),
    }),
    rpc: async () => ({ data: [], error: null }),
  });
});

function expectNoReadsOrWrites() {
  expect(mocks.admin).not.toHaveBeenCalled();
  expect(mocks.header).not.toHaveBeenCalled();
  expect(mocks.attendance).not.toHaveBeenCalled();
}

describe("private player tracking", () => {
  it.each(["anonymous", "expired", "unavailable"])("redirects an %s session before checking privileges", async (state) => {
    if (state === "unavailable") mocks.claims.mockRejectedValue(new Error("Unavailable"));
    else mocks.claims.mockResolvedValue({
      data: { claims: state === "anonymous" ? null : user },
      error: state === "expired" ? new Error("Expired") : null,
    });
    await expect(render()).rejects.toThrow("redirect:/connexion");
    expect(mocks.role).not.toHaveBeenCalled();
    expectNoReadsOrWrites();
  });

  it("keeps the private account restriction even for a purported owner", async () => {
    mocks.claims.mockResolvedValue({
      data: { claims: { ...user, email: "other@example.test", user_metadata: { role: "owner" } } },
      error: null,
    });
    await expect(render()).rejects.toThrow("not-found");
    expect(mocks.role).not.toHaveBeenCalled();
    expectNoReadsOrWrites();
  });

  it.each([null, "game_staff", "unknown"])("refuses a matching email with role %s", async (role) => {
    mocks.role.mockResolvedValue({ data: role, error: null });
    await expect(render()).rejects.toThrow("not-found");
    expect(mocks.role).toHaveBeenCalledOnce();
    expectNoReadsOrWrites();
  });

  it.each(["rpc", "timeout"])("denies access on a role lookup failure (%s)", async (failure) => {
    if (failure === "rpc") mocks.role.mockResolvedValue({ data: "owner", error: { code: "error" } });
    else mocks.role.mockRejectedValue(new Error("Timeout"));
    await expect(render()).rejects.toThrow("not-found");
    expectNoReadsOrWrites();
  });

  it("authorizes once per request and rechecks after revocation", async () => {
    await render();
    expect(mocks.claims).toHaveBeenCalledOnce();
    expect(mocks.role).toHaveBeenCalledOnce();
    expect(mocks.attendance).toHaveBeenCalledOnce();
    expect(mocks.listUsers).toHaveBeenCalledOnce();

    vi.clearAllMocks();
    mocks.role.mockResolvedValue({ data: null, error: null });
    await expect(render()).rejects.toThrow("not-found");
    expect(mocks.role).toHaveBeenCalledOnce();
    expectNoReadsOrWrites();
  });
});
