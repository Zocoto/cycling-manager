import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateSportingDirectorProfile } from "./actions";
import { initialSportingDirectorProfileState } from "./profile-state";

const { rpc, director } = vi.hoisted(() => ({
  rpc: vi.fn(),
  director: {
    id: "ds", display_name: "Paul Léon", country_id: "a17c9f49-aee0-4087-ab31-3f461d113635",
    avatar_key: "director_m_01", is_email_visible: false,
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../tutorial-actions", () => ({ setTutorialStepAction: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    from(table: string) {
      return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() {
          if (table === "sporting_directors") return { data: director };
          if (table === "countries") return { data: { id: director.country_id } };
          throw new Error(table);
        },
      };
    },
  }),
}));

function portrait() {
  const form = new FormData();
  form.set("avatarOnly", "true");
  form.set("avatarKey", "director_f_06");
  form.set("christmasCosmetics", '["bois-renne"]');
  form.set("halloweenCosmetics", "[]");
  return form;
}

describe("enregistrement depuis le pinceau", () => {
  beforeEach(() => {
    rpc.mockReset().mockResolvedValue({ error: null });
  });

  it.each([false, true])("conserve le profil et la visibilité de l’adresse (%s)", async visible => {
    director.is_email_visible = visible;
    const form = portrait();
    form.set("displayName", "Autre nom");
    form.set("countryId", "autre");
    form.set("hideEmail", String(visible));
    const result = await updateSportingDirectorProfile(initialSportingDirectorProfileState, form);
    expect(result.status).toBe("success");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("save_sporting_director_seasonal_cosmetics", {
      p_user: "owner", p_display_name: director.display_name, p_country: director.country_id,
      p_email_visible: visible, p_avatar: "director_f_06", p_frame: null,
      p_christmas_items: ["bois-renne"], p_halloween_items: [],
    });
  });

  it("refuse un accessoire invalide avant toute écriture", async () => {
    const form = portrait();
    form.set("christmasCosmetics", '["carnet-eclaireur"]');
    const result = await updateSportingDirectorProfile(initialSportingDirectorProfileState, form);
    expect(result.status).toBe("error");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("conserve la modification du nom et de la confidentialité depuis le profil normal", async () => {
    const form = portrait();
    form.delete("avatarOnly");
    form.set("countryId", director.country_id);
    form.set("displayName", "Nom choisi");
    form.set("hideEmail", "true");
    const result = await updateSportingDirectorProfile(initialSportingDirectorProfileState, form);
    expect(result.status).toBe("success");
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_display_name: "Nom choisi", p_email_visible: false });
  });
});
