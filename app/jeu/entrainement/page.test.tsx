import { beforeEach, describe, expect, it, vi } from "vitest";

const loaders = vi.hoisted(() => ({
  training: vi.fn(), preparation: vi.fn(), reconnaissance: vi.fn(), jerseys: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({}) }));
vi.mock("@/lib/supabase/authenticated-user", () => ({
  getAuthenticatedUser: async () => ({ data: { user: { id: "manager" } } }),
}));
vi.mock("@/lib/tutorial/progress", () => ({ getAuthenticatedTutorialProgress: async () => null }));
vi.mock("@/services/game-header-data", () => ({ getGameHeaderData: async () => ({}) }));
vi.mock("@/services/team-training", () => ({ getCurrentTeamTrainingOverview: loaders.training }));
vi.mock("@/services/team-rider-preparation", () => ({ getCurrentTeamRiderPreparationOverview: loaders.preparation }));
vi.mock("@/services/team-race-reconnaissance", () => ({ getCurrentTeamRaceReconnaissanceOverview: loaders.reconnaissance }));
vi.mock("@/services/rider-preview-championship-jersey", () => ({ getRiderChampionshipJerseyOverrides: loaders.jerseys }));

import TrainingPage from "./page";

describe("training page reads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loaders.training.mockResolvedValue({ riders: [], trainers: [], lowFormRestGain: 5 });
    loaders.preparation.mockResolvedValue({});
    loaders.reconnaissance.mockResolvedValue({ riders: [{ id: "rider" }] });
    loaders.jerseys.mockResolvedValue({});
  });

  it.each([
    ["preparation", 0, 1, 0],
    ["reconnaissance", 0, 0, 1],
    [undefined, 1, 0, 0],
    ["unknown", 1, 0, 0],
  ] as const)("loads only the active tab for %s", async (onglet, training, preparation, reconnaissance) => {
    await TrainingPage({ searchParams: Promise.resolve({ onglet }) });
    expect(loaders.training).toHaveBeenCalledTimes(training);
    expect(loaders.preparation).toHaveBeenCalledTimes(preparation);
    expect(loaders.reconnaissance).toHaveBeenCalledTimes(reconnaissance);
    expect(loaders.jerseys).toHaveBeenCalledTimes(reconnaissance);
  });
});
