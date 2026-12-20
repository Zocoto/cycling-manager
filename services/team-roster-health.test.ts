import { describe, expect, it, vi } from "vitest";
import { getCurrentTeamRosterHealth } from "./team-health";

type Client = Parameters<typeof getCurrentTeamRosterHealth>[0];

describe("roster health", () => {
  it("uses a single authenticated read and keeps the fields shown on the roster and export", async () => {
    const row = {
      id: "rider", form: 82, fatigue: 2, morale: 63.5, personalityKey: "sociable", seasonRaceDays: 11,
      abilityCodes: ["etapovore", "panache"], heightCm: 175, weightKg: 68, baselineWeightKg: 70,
      injury: { code: "unknown", expectedRecoveryAt: "2026-12-29T08:30:00Z" },
      formCamp: { type: "premium", startDay: 3, endDay: 6 },
      moraleEvents: [{ label: "Victoire", delta: 1.5, occurredAt: "2026-12-19T15:00:00Z" }],
    };
    const rpc = vi.fn().mockResolvedValue({
      data: { teamName: "DS", gameYear: 6, currentDayNumber: 2, riders: [row] }, error: null,
    });
    const result = await getCurrentTeamRosterHealth({ rpc } as unknown as Client);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_current_team_roster_health");
    expect(result?.riders[0]).toMatchObject({
      ...row, hasEtapovore: true,
      injury: { label: "Blessure en cours", expectedRecoveryAt: row.injury.expectedRecoveryAt },
      formCamp: { ...row.formCamp, label: "Stage premium" },
    });
  });

  it("returns no snapshot without an active team", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    expect(await getCurrentTeamRosterHealth({ rpc } as unknown as Client)).toBeNull();
  });
});
