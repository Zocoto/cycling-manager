import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { RaceCalendarEdition, RaceCalendarStage } from "@/lib/game/race-calendar";
import { RaceStageExperience } from "./race-stage-experience";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// router.refresh() merges new server props but retains the tab opened during the live.
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial: unknown) => react.useState(initial === "results" ? "live" : initial),
  };
});

vi.mock("next/dynamic", () => ({
  default: () => (props: Record<string, unknown>) => {
    if ("lockedSimulations" in props) {
      return <div data-player={String(props.mode)} />;
    }
    return "officialResults" in props ? <div data-classification /> : null;
  },
}));

type Props = ComponentProps<typeof RaceStageExperience>;

const stage: RaceCalendarStage = {
  id: "etape-1", stageNumber: 1, dayNumber: 18, daySlot: "early", name: "Étape 1",
  status: "in_progress", departureAt: "2026-12-21T13:00:00Z", distanceKm: 144,
  stageType: "road", profileType: "flat", segments: [],
};
const edition: RaceCalendarEdition = {
  id: "tour", raceId: "tour", slug: "tour", name: "Tour", shortName: null,
  raceFormat: "stage_race", competitionType: "standard", stages: [stage],
  countryCode: "DE", countryName: "Allemagne", prestigeRank: 1,
  categoryCode: "regional", categoryName: "Régionale", registrationPolicy: "closed",
  minimumRosterSize: 1, maximumRosterSize: 6, minimumReputation: null,
  registrationClosesAt: null, wildcardClosesAt: null, withdrawalClosesAt: null,
  engagedRiderCount: 85, engagedRiders: [], currentTeamRegistration: null,
};
const locked: Props["lockedSimulations"] = [{
  stageId: stage.id, raceEditionId: edition.id, engineVersion: "test", seed: "tour",
  input: {
    id: stage.id, name: stage.name, stageType: "road", profileType: stage.profileType,
    isStageRace: true, seed: "tour", segments: stage.segments, riders: [],
  },
  simulation: {
    stageId: stage.id, seed: "tour", resolvedRiders: [], timeline: [], results: [],
    primes: [], mountainPoints: {}, sprintPoints: {},
  },
}];
const props: Props = {
  entry: { edition, stage },
  gameYear: 6, currentDirectorId: "ds", initialMessages: [], courseJournal: [],
  nowIso: "2026-12-21T13:24:01Z", lockedSimulations: [], postRaceInterview: null,
  officialResults: {
    editionId: edition.id, isComplete: false, general: [], generalIsProvisional: true,
    attackParticipants: [], secondary: [],
    stages: [{ stageId: stage.id, stageName: stage.name, stageNumber: 1, results: [] }],
  },
};

function render(changes: Partial<Props> = {}) {
  return renderToStaticMarkup(<RaceStageExperience {...props} {...changes} />);
}

describe("passage du direct aux résultats", () => {
  it("affiche les résultats après actualisation sans redémarrer le moteur local", () => {
    const live = render({
      nowIso: "2026-12-21T13:23:59Z", officialResults: null, lockedSimulations: locked,
    });
    expect(live).toContain('data-player="live"');

    const finished = render();
    expect(finished).toContain("data-classification");
    expect(finished).not.toContain("data-player");
    expect(finished).not.toContain("Actualisation automatique");
    expect(finished).toContain('href="/jeu/resultats/tour/1?replay=1"');
  });

  it("garde le classement masqué sur un replay demandé", () => {
    const replay = render({ replayRequested: true, lockedSimulations: locked });
    expect(replay).toContain('data-player="replay"');
    expect(replay).not.toContain("data-classification");
  });

  it("attend le scénario de la bonne étape si le replay est demandé", () => {
    const waiting = render({
      replayRequested: true, lockedSimulations: [{ ...locked[0], stageId: "etape-2" }],
    });
    expect(waiting).toContain("Le replay se prépare");
    expect(waiting).not.toContain("data-player");
    expect(waiting).not.toContain("data-classification");
  });

  it("attend le scénario en direct puis le classement à l’arrivée", () => {
    const live = render({ nowIso: "2026-12-21T13:23:59Z", officialResults: null });
    expect(live).toContain("Le direct se prépare");
    expect(live).not.toContain("data-player");
    const finished = render({ officialResults: null });
    expect(finished).toContain("Le classement se met en place");
    expect(finished).not.toContain("data-player");
  });
});
