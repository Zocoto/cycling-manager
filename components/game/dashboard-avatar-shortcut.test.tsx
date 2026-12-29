import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DashboardAvatarShortcut } from "./dashboard-avatar-shortcut";
import { SportingDirectorProfileForm } from "./sporting-director-profile-form";

vi.mock("@/components/tutorial/tutorial-provider", () => ({ useTutorial: () => ({ activeTutorial: null }) }));
vi.mock("@/app/jeu/directeur-sportif/actions", () => ({ updateSportingDirectorProfile: vi.fn() }));

const profile = {
  countries: [],
  initialDisplayName: "Paul Léon",
  initialCountryId: "country",
  initialAvatarKey: "director_m_01",
  initialAvatarFrameKey: null,
  initialIsEmailVisible: false,
  hasAlphaTesterTrophy: false,
  hasAssiduTrophy: false,
  hasHiddenSwitchbackTrophy: false,
};

describe("raccourci de l’avatar du bureau", () => {
  it("réunit le pinceau et le portrait dans un seul lien et garde le cadre", () => {
    const html = renderToStaticMarkup(
      <DashboardAvatarShortcut profileName="Paul Léon" avatarKey="director_m_01" frameKey="alpha_tester" />,
    );
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/jeu/directeur-sportif?editer=avatar"');
    expect(html).toContain('aria-label="Modifier mon avatar"');
    expect(html).toContain('data-avatar-frame="alpha_tester"');
    expect(html).toContain("h-24 w-24 sm:h-32 sm:w-32");
  });

  it("ouvre directement Style et propose la sauvegarde pour un profil complet", () => {
    const html = renderToStaticMarkup(<SportingDirectorProfileForm {...profile} openAvatarEditor
      halloweenWardrobe={{ owned: ["pumpkin-cap"], selected: [] }}
      christmasWardrobe={{ owned: ["tenue-facteur", "bois-renne"], selected: ["bois-renne"] }} />);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('id="avatar-panel-style"');
    expect(html).toContain("Mes skins");
    expect(html).toContain("Maillot du facteur des neiges");
    expect(html).toContain("Casquette citrouille");
    expect(html).toContain('data-christmas-art="bois-renne"');
    expect(html).not.toContain("Manteau du Père Noël");
    expect(html).toContain("Enregistrer mon avatar");
    expect(html).not.toContain("Valider ce portrait");
  });

  it("ouvre les tenues classiques sans afficher de collection vide", () => {
    const html = renderToStaticMarkup(<SportingDirectorProfileForm {...profile} openAvatarEditor />);
    expect(html).toContain("Maillots et tenues");
    expect(html).not.toContain("Mes skins");
  });

  it("conserve les initiales et la création du visage avant validation du premier profil", () => {
    const link = renderToStaticMarkup(<DashboardAvatarShortcut profileName="Paul Léon" />);
    expect(link).toContain('aria-label="Créer mon avatar"');
    expect(link).toContain(">PL<");
    expect(link).toContain("h-24 w-24");
    expect(link).toContain("sm:h-32 sm:w-32");
    const html = renderToStaticMarkup(<SportingDirectorProfileForm {...profile} openAvatarEditor
      initialAvatarKey={null} initialCountryId={null} />);
    expect(html).toContain('id="avatar-panel-face"');
    expect(html).toContain("Valider ce portrait");
    expect(html).not.toContain("Enregistrer mon avatar");
  });

  it("laisse le profil ordinaire accessible sans ouvrir la fenêtre", () => {
    expect(renderToStaticMarkup(<SportingDirectorProfileForm {...profile} />)).not.toContain('role="dialog"');
  });
});
