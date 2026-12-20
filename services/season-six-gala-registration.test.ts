import { describe, expect, it, vi } from "vitest";
import { getCurrentSeasonSixGalaContext } from "./season-six-gala-registration";

const payload = {
  isOpen: true, closesAt: "2026-12-31T18:00:00+01:00", targetGameYear: 7,
  team: { id: "00000000-0000-4000-8000-000000000001", name: "Team", futureName: "Team 2027" },
  program: null, selections: {}, courseCounts: { "ct-e3": 3 },
  riders: [{
    rider_id: "00000000-0000-4000-8000-000000000002", first_name: "Jean", last_name: "Fictif", mountain: 75.125,
    hills: 70, flat: 70, time_trial: 70, cobbles: 70, sprint: 70, frozen_admission: true,
  }],
  programCapacity: { limit: 22, counts: { "pro-tour": 21, continental: 22 } },
};
function clientFor(data: unknown) {
  const rpc = vi.fn(() => ({ abortSignal: vi.fn().mockResolvedValue({ data, error: null }) }));
  return { client: { rpc } as unknown as Parameters<typeof getCurrentSeasonSixGalaContext>[0], rpc };
}

describe("contexte du gala S6", () => {
  it("charge l’effectif et les capacités en une lecture, sans écrêter la progression", async () => {
    const { client, rpc } = clientFor(payload);
    const context = await getCurrentSeasonSixGalaContext(client);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_current_season_six_gala_context");
    expect(context.riders[0]).toMatchObject({ mountain: 75.125, continentalAdmitted: true });
    expect(context.programCapacity).toEqual(payload.programCapacity);
  });

  it.each([
    null,
    { ...payload, closesAt: "2026-12-03T17:00:00Z" },
    { ...payload, courseCounts: { "ct-alpe": 0 } },
    { ...payload, targetGameYear: 6 },
    { ...payload, riders: [...payload.riders, ...payload.riders] },
    { ...payload, programCapacity: { ...payload.programCapacity, limit: 23 } },
  ])("n’accepte aucun contexte incohérent ni d’une autre édition", async data => {
    await expect(getCurrentSeasonSixGalaContext(clientFor(data).client)).rejects.toThrow("temporairement indisponibles");
  });
});
