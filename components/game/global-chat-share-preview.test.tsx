import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { PreviewVisual, RiderPrimaryRatings } from "@/components/game/global-chat-share-preview";
import { RIDER_RATING_AXES } from "@/lib/game/rider-profile";
import type { RiderQuickPreview } from "@/lib/game/rider-quick-preview";
import type { GlobalChatPreview } from "@/services/global-chat";
import { normalizeNationalJerseyDraft } from "@/lib/game/national-jersey-preview";
import type { RiderJerseyAppearance } from "@/lib/rider-jersey";

vi.mock("next/dynamic", () => ({ default: () => function Avatar({ jersey }: { jersey: RiderJerseyAppearance }) {
  return <span data-avatar-status={jersey.status} data-avatar-country={jersey.countryCode} data-avatar-design-color={jersey.nationalDesign?.baseColor} />;
} }));

const details: RiderQuickPreview = {
  id: "rider-1",
  name: "Coureur exemple",
  age: 24,
  potentialSteps: 6,
  scoutedPotential: { kind: "exact", steps: 6 },
  country: { name: "France", code: "FR" },
  team: { id: "team-1", name: "Équipe exemple" },
  ratings: Object.fromEntries(
    RIDER_RATING_AXES.map((axis, index) => [axis.key, { kind: "exact", value: 60 + index }]),
  ) as NonNullable<RiderQuickPreview["ratings"]>,
  equipmentRatingBonuses: {},
  ratingVisibility: "exact",
};

describe("aperçu de coureur partagé dans le chat", () => {
  const preview: GlobalChatPreview = {
    type: "rider", entityId: "rider-1", publicIdentifier: "rider-1", title: "Coureur exemple", subtitle: "Équipe exemple", href: "/jeu/coureurs/rider-1",
    country: { name: "France", code: "FR" }, age: 24, riderAvatarProfileKey: "europe", riderAvatarSeed: 1,
    directorAvatarKey: null, directorAvatarFrameKey: null, teamId: "team-1",
    palette: { primaryColor: "#123456", secondaryColor: "#abcdef", accentColor: "#ffffff" }, jerseyPattern: "solid", jerseyStatus: "sponsored",
  };

  it("affiche le maillot distinctif reçu par la requête de notes existante", () => {
    const html = renderToStaticMarkup(<PreviewVisual preview={preview} championshipJersey={{ status: "national-champion", countryCode: "FR", nationalDesign: normalizeNationalJerseyDraft({ baseColor: "#13579B" }), primaryColor: "#ffffff", secondaryColor: "#0000ff", accentColor: "#ff0000", pattern: "solid" }} />);
    expect(html).toContain('data-avatar-status="national-champion"');
    expect(html).toContain('data-avatar-country="FR"');
    expect(html).toContain('data-avatar-design-color="#13579B"');
  });

  it("garde la palette du message pendant le chargement ou avec une ancienne réponse", () => {
    const html = renderToStaticMarkup(<PreviewVisual preview={preview} />);
    expect(html).toContain('data-avatar-status="sponsored"');
    expect(html).not.toContain('data-avatar-country=');
  });

  it("affiche seulement les six notes primaires de la fiche", () => {
    const html = renderToStaticMarkup(
      <RiderPrimaryRatings details={details} unavailable={false} />,
    );

    for (const axis of RIDER_RATING_AXES.filter((entry) => entry.importance === "primary")) {
      expect(html).toContain(`>${axis.shortLabel}</span>`);
    }
    expect(html).not.toContain(">REC</span>");
    expect(html).toContain("data-chat-primary-ratings");
  });

  it("conserve une indication de chargement puis d’indisponibilité", () => {
    const loading = renderToStaticMarkup(
      <RiderPrimaryRatings details={null} unavailable={false} />,
    );
    const unavailable = renderToStaticMarkup(
      <RiderPrimaryRatings details={null} unavailable />,
    );

    expect(loading).toContain("Chargement des notes primaires");
    expect(unavailable).toContain("Notes indisponibles");
  });
});
