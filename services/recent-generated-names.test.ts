import { describe, expect, it, vi } from "vitest";
import { loadNameDrawContexts } from "./recent-generated-names";

const countries = [{ id: "a", iso_alpha2: "BW" }, { id: "b", iso_alpha2: "LS" }];
function client(response: unknown) {
  const rpc = vi.fn(() => ({ abortSignal: () => ({ returns: async () => response }) }));
  return { rpc } as unknown as NonNullable<Parameters<typeof loadNameDrawContexts>[1]>;
}
describe("recent names", () => {
  it("performs one bounded query per batch and does not mix national histories", async () => {
    const row = { country_id: "b", first_name: "Abel", last_name: "Molapo" };
    const admin = client({ data: [row, { ...row, country_id: "other" }] });
    const contexts = await loadNameDrawContexts([...countries, countries[0]], admin);
    expect(admin.rpc).toHaveBeenCalledExactlyOnceWith("get_recent_generated_names", { p_country_ids: ["a", "b"] });
    expect(contexts.get("a")).toEqual({ countryCode: "BW", recent: [] });
    expect(contexts.get("b")).toEqual({ countryCode: "LS", recent: [row] });
  });
  it("keeps local pools available when the history read fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const contexts = await loadNameDrawContexts(countries, client({ error: new Error("timeout") }));
      expect(contexts.get("a")).toEqual({ countryCode: "BW", recent: [] });
    } finally { warn.mockRestore(); }
  });
});
