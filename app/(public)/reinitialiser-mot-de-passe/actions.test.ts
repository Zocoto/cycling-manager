import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  getClaims: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(`redirect:${url}`); },
}));

import { updatePassword } from "./actions";
import { initialPasswordUpdateState } from "./password-update-state";

function reset() {
  const form = new FormData();
  form.set("password", "new-test-password");
  form.set("passwordConfirmation", "new-test-password");
  return updatePassword(initialPasswordUpdateState, form);
}

const success = "redirect:/connexion?status=password-updated";
const failure = { code: "unexpected_failure", status: 500, message: "private details" };
const log = { code: failure.code, status: failure.status };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  auth.getClaims.mockReset().mockResolvedValue({ data: { claims: { sub: "fixture" } }, error: null });
  auth.updateUser.mockReset().mockResolvedValue({ error: null });
  auth.signOut.mockReset().mockResolvedValue({ error: null });
});

afterEach(() => { vi.restoreAllMocks(); });

describe("password recovery session cleanup", () => {
  it("requests a global sign-out only after a successful update", async () => {
    await expect(reset()).rejects.toThrow(success);
    expect(auth.updateUser).toHaveBeenCalledBefore(auth.signOut);
    expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "global" });
    expect(console.error).not.toHaveBeenCalled();
  });

  it("leaves sessions untouched on invalid claims or unsuccessful updates", async () => {
    auth.getClaims.mockResolvedValueOnce({ data: null, error: failure });
    await expect(reset()).resolves.toMatchObject({ status: "error" });
    expect(auth.updateUser).not.toHaveBeenCalled();
    auth.updateUser.mockResolvedValueOnce({ error: failure });
    await expect(reset()).resolves.toMatchObject({ status: "error" });
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.any(String), log);
  });

  it.each(["returned", "thrown"])("falls back to local sign-out for a %s error", async (mode) => {
    if (mode === "returned") auth.signOut.mockResolvedValueOnce({ error: failure });
    else auth.signOut.mockRejectedValueOnce(failure);
    await expect(reset()).rejects.toThrow(success);
    expect(auth.signOut.mock.calls).toEqual([[{ scope: "global" }], [{ scope: "local" }]]);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("global"), log);
  });

  it("never logs raw exceptions or repeats a completed password change", async () => {
    auth.signOut.mockRejectedValue(new Error("private details"));
    await expect(reset()).rejects.toThrow(success);
    expect(auth.updateUser).toHaveBeenCalledTimes(1);
    expect(auth.signOut).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenNthCalledWith(2, expect.stringContaining("local"), { code: "unknown", status: null });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private details");
  });
});
