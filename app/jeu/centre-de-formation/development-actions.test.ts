import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  loadOverview: vi.fn(),
  selectRoster: vi.fn(),
  rpc: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc })),
}));
vi.mock("@/services/development-team", () => ({ getDevelopmentTeamOverview: mocks.loadOverview }));
vi.mock("@/lib/game/development-race-auto-selection", () => ({ selectDevelopmentRaceRoster: mocks.selectRoster }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/navigation", () => ({ redirect: (href: string) => { throw new Error(href); } }));

import { autoRegisterDevelopmentRacesAction } from "./development-actions";

const id = (suffix: number) => `00000000-0000-4000-8000-${String(suffix).padStart(12, "0")}`;

function openRace(suffix: number) {
  return { id: id(suffix), canRegister: true, competitionType: "open", registration: null };
}

describe("automatic junior club registrations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: id(90) } }, error: null });
  });

  it("uses fresh team data and saves only eligible empty races without a manual draft", async () => {
    const classic = { ...openRace(1), profileType: "hilly" };
    const tour = { ...openRace(2), raceFormat: "stage_race" };
    const draft = openRace(3);
    const underfilled = openRace(4);
    const roster = [{ id: id(10) }, { id: id(11) }, { id: id(12) }];
    mocks.loadOverview.mockResolvedValue({
      team: { status: "active" },
      roster,
      races: [
        classic, tour, draft, underfilled,
        { ...openRace(5), registration: { status: "registered", riderIds: [id(12)] } },
        { ...openRace(6), registration: { status: "withdrawn", riderIds: [] } },
        { ...openRace(7), canRegister: false },
        { ...openRace(8), competitionType: "national_road" },
      ],
    });
    mocks.selectRoster
      .mockReturnValueOnce([id(10), id(11)])
      .mockReturnValueOnce([id(11), id(12)])
      .mockReturnValueOnce([]);
    mocks.rpc.mockResolvedValue({ data: 1, error: null });

    await expect(autoRegisterDevelopmentRacesAction([draft.id])).resolves.toEqual({
      ok: true, registeredCount: 1, skippedCount: 3,
    });
    expect(mocks.loadOverview).toHaveBeenCalledWith(id(90), "effectif");
    expect(mocks.selectRoster.mock.calls).toEqual([[classic, roster], [tour, roster], [underfilled, roster]]);
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("register_unentered_current_development_races", {
      p_updates: [
        { raceEditionId: classic.id, riderIds: [id(10), id(11)] },
        { raceEditionId: tour.id, riderIds: [id(11), id(12)] },
      ],
    });
    expect(mocks.revalidate).toHaveBeenCalledWith("/jeu/centre-de-formation");
  });

  it("does not submit an empty batch if no race can field a team", async () => {
    mocks.loadOverview.mockResolvedValue({ team: { status: "active" }, roster: [], races: [openRace(1)] });
    mocks.selectRoster.mockReturnValue([]);
    await expect(autoRegisterDevelopmentRacesAction()).resolves.toEqual({ ok: true, registeredCount: 0, skippedCount: 1 });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("validates the draft exclusion input and requires the signed-in director", async () => {
    await expect(autoRegisterDevelopmentRacesAction(["invalid"])).resolves.toMatchObject({ ok: false });
    expect(mocks.getUser).not.toHaveBeenCalled();
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(autoRegisterDevelopmentRacesAction()).rejects.toThrow("/connexion");
    expect(mocks.loadOverview).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
