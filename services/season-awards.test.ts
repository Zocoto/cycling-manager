import { describe, expect, it, vi } from "vitest";

import { getSportingDirectorSeasonAwards } from "./season-awards";

describe("getSportingDirectorSeasonAwards", () => {
  it("charge le coureur et le compteur du Trophée Poupou dans l’étagère du DS", async () => {
    let columns = "";
    const row = {
      id: "poupou-s5",
      season_id: "season-5",
      award_key: "poupou",
      title: "Trophée Poupou",
      description: "Le DS du coureur qui a collectionné le plus de deuxièmes places cette saison.",
      recipient_type: "director",
      rider_id: "rider-1",
      academy_rider_id: null,
      team_id: "team-1",
      sporting_director_id: "director-1",
      recipient_name: "Paul du podium",
      team_name: "Vélo Club",
      stat_value: "12",
      stat_label: "deuxièmes places",
      metadata: { detail: "Anaïs Martin · 12 deuxièmes places" },
      awarded_at: "2026-12-01T10:00:00Z",
      seasons: { name: "Saison 5", game_year: 5 },
    };
    const query = {
      select: vi.fn((selection: string) => { columns = selection; return query; }),
      eq: vi.fn(() => query),
      order: vi.fn(() => query),
      returns: vi.fn(async () => ({
        // Respect the selected projection: omitting metadata loses the tooltip detail.
        data: [{ ...row, metadata: columns.split(", ").includes("metadata") ? row.metadata : undefined }],
        error: null,
      })),
    };
    const supabase = { from: vi.fn(() => query) };

    const awards = await getSportingDirectorSeasonAwards(
      supabase as unknown as Parameters<typeof getSportingDirectorSeasonAwards>[0],
      "director-1",
    );

    expect(query.eq).toHaveBeenCalledWith("sporting_director_id", "director-1");
    expect(awards).toEqual([expect.objectContaining({
      key: "poupou",
      recipientType: "director",
      sportingDirectorId: "director-1",
      riderId: "rider-1",
      statValue: 12,
      metadata: expect.objectContaining({ detail: "Anaïs Martin · 12 deuxièmes places" }),
    })]);
  });
});
