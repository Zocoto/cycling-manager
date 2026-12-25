import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TransferRiderShortlistControl } from "@/components/game/transfer-rider-shortlist-control";
import { loadProfileShortlistStatus } from "./transfer-rider-shortlist";

vi.mock("@/app/jeu/transferts/actions", () => ({ setTransferRiderShortlistAction: vi.fn() }));

const rider = {
  id: "00000000-0000-4000-8000-000000000100",
  status: "active",
  canManage: false,
  currentTeam: { id: "other", displayName: "Team", shortName: null, divisionCode: "world", divisionName: "World" },
};

function session() {
  const query = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn(),
  };
  return { query, client: query as unknown as Parameters<typeof loadProfileShortlistStatus>[0] };
}

describe("Shortlist sur la fiche d’un coureur", () => {
  it.each([
    { ...rider, canManage: true },
    { ...rider, currentTeam: { ...rider.currentTeam, id: "mine" } },
    { ...rider, status: "retired" },
  ])("ne charge rien pour son propre effectif ou un retraité", async (profile) => {
    const { client, query } = session();
    expect(await loadProfileShortlistStatus(client, profile, "mine")).toBe("hidden");
    expect(query.from).not.toHaveBeenCalled();
  });

  it.each([rider, { ...rider, status: "free_agent", currentTeam: null }])(
    "charge seulement la référence de ce coureur ($status) pour la session en cours",
    async (profile) => {
      const { client, query } = session();
      query.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
      expect(await loadProfileShortlistStatus(client, profile, "mine")).toBe("unsaved");
      expect(query.from).toHaveBeenCalledExactlyOnceWith("rider_shortlist");
      expect(query.select).toHaveBeenCalledExactlyOnceWith("rider_id");
      expect(query.eq).toHaveBeenCalledExactlyOnceWith("rider_id", rider.id);
      query.maybeSingle.mockResolvedValueOnce({ data: { rider_id: rider.id }, error: null });
      expect(await loadProfileShortlistStatus(client, profile, "mine")).toBe("saved");
    },
  );

  it("n'affiche pas un faux état en cas d'indisponibilité", async () => {
    const { client, query } = session();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      query.maybeSingle.mockResolvedValueOnce({ data: null, error: { code: "timeout" } })
        .mockRejectedValueOnce(new Error("network"));
      expect(await loadProfileShortlistStatus(client, rider, "mine")).toBe("unavailable");
      expect(await loadProfileShortlistStatus(client, rider, "mine")).toBe("unavailable");
    } finally {
      log.mockRestore();
    }
  });

  it.each([true, false])("conserve l'identifiant et la fiche pour ajouter ou retirer le coureur (saved=%s)", (saved) => {
    const path = `/jeu/coureurs/${rider.id}`;
    const html = renderToStaticMarkup(
      <TransferRiderShortlistControl riderId={rider.id} riderName="Louis Roux" saved={saved} returnPath={path} tone="dark" />,
    );
    expect(html).toContain(saved ? "Dans ma shortlist · retirer" : "Ajouter à ma shortlist");
    expect(html).toContain(`name="saved" value="${!saved}"`);
    expect(html).toContain(`name="rider_id" value="${rider.id}"`);
    expect(html).toContain(`name="return_path" value="${path}"`);
    expect(html).toContain(saved ? 'fill="currentColor"' : 'fill="none"');
  });
});
