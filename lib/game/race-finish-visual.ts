import {
  isRaceSprinterRole,
  type FinalBattleScenario,
  type RiderSimulationInput,
} from "./race-simulation";

export const FINAL_KILOMETER_DURATION_MS = 8_000;
export const FINAL_FINISH_PASSAGE_DURATION_MS = 5_000;
export const FINISH_LINE_REVEAL_METERS = 500;
export const SAME_TIME_FINISH_VISUAL_STEP_SECONDS = 0.16;
export const ROAD_FINISH_LINE_PCT = 76;
const FINISH_RUNOUT_MS = 2_000;

type RoadFinisher = {
  riderId: string;
  status: string;
  rank: number | null;
  gapToWinnerSeconds: number;
};

// Like the cyclocross finish camera, use a single presentation clock for the
// front wheels and the order strip. Only compress the waits between groups.
export function buildRoadFinishPlan<T extends RoadFinisher>(results: readonly T[]) {
  const riders = results.filter((row): row is T & { rank: number } =>
    row.status === "finished" && row.rank !== null && row.rank > 0,
  ).sort((a, b) => a.rank - b.rank);
  const step = SAME_TIME_FINISH_VISUAL_STEP_SECONDS * 1_000;
  let scheduledMs = 0;
  const extra = riders.map((row, i) => {
    if (!i) return 0;
    const gap = row.gapToWinnerSeconds * 1_000;
    const slot = Math.max(scheduledMs + step, Number.isFinite(gap) ? gap : 0);
    const wait = slot - scheduledMs - step;
    scheduledMs = slot;
    return Math.min(wait, 1_500 - step);
  });
  const budget = Math.max(0, 9_000 - step * (riders.length - 1));
  const compression = Math.min(1, budget / Math.max(1, extra.reduce((a, b) => a + b, 0)));
  const crossings = new Map<string, number>();
  let timeMs = 0;
  riders.forEach((row, i) => {
    if (i) timeMs += step + Math.floor(extra[i] * compression);
    crossings.set(row.riderId, timeMs);
  });
  return { riders, crossings, durationMs: timeMs + FINISH_RUNOUT_MS };
}

// Enter the fixed camera without exposing the final order at the start of
// the sprint. Close-up spacing eases into a common speed at the timing seam.
export function getRoadFinishFrame(
  approachPct: number, metersRemaining: number, elapsedMs: number, crossingMs: number, seed = 0,
) {
  const sinceMs = elapsedMs - crossingMs;
  const crossed = metersRemaining <= 0 && sinceMs >= 0;
  // The tracking shot hands off to a stationary camera. Once framed, even
  // a delayed rider must keep rolling forward instead of sliding backwards.
  const align = smoothstep(clamp((700 - metersRemaining) / 200, 0, 1));
  const remaining = clamp(metersRemaining / FINISH_LINE_REVEAL_METERS, 0, 1);
  const spread = sinceMs < 0 ? -30 * Math.expm1(sinceMs / 1_250) : 0;
  // Keep the front runners shoulder to shoulder until the final kick. Their
  // initial stagger is seeded by rider, never by their place on the podium.
  const kick = Math.min(6, spread, (30 - spread) * .3);
  const groupGap = spread - kick;
  const stagger = 2 * Math.sin(seed % 101);
  const front = ROAD_FINISH_LINE_PCT - groupGap -
    (26 + stagger - .65 * groupGap) * remaining ** .8 -
    kick * clamp(1 - metersRemaining / 175, 0, 1) + Math.max(0, sinceMs) * .024;
  const x = approachPct * (1 - align) + front * align;
  return { x, crossed, exited: x >= 119, align };
}

type SprintVisualRider = Pick<
  RiderSimulationInput,
  "id" | "teamId" | "role"
>;

type SprintVisualBattleRider = Pick<
  RiderSimulationInput,
  "id" | "name" | "teamId" | "role" | "ratings"
>;

type SprintVisualResult = {
  riderId: string;
  status: "finished" | "did_not_finish" | "outside_time_limit";
  rank: number | null;
  energyAfter: number;
};

export type SprintVisualBattle = {
  favoriteRiderIds: string[];
  wheelTargetByRiderId: Record<string, string>;
  dominantWinnerId: string | null;
};

export type SprintVisualTeam = {
  teamId: string;
  riderIds: string[];
  trainRiderIds: string[];
};

export function buildSprintVisualTeams(
  riders: readonly SprintVisualRider[]
): SprintVisualTeam[] {
  const teams = new Map<
    string,
    SprintVisualTeam & {
      leadoutRiderIds: string[];
      sprinterRiderIds: string[];
    }
  >();

  for (const rider of riders) {
    const team = teams.get(rider.teamId) ?? {
      teamId: rider.teamId,
      riderIds: [],
      trainRiderIds: [],
      leadoutRiderIds: [],
      sprinterRiderIds: [],
    };
    team.riderIds.push(rider.id);
    if (rider.role === "leadout") {
      team.leadoutRiderIds.push(rider.id);
    } else if (isRaceSprinterRole(rider.role)) {
      team.sprinterRiderIds.push(rider.id);
    }
    teams.set(rider.teamId, team);
  }

  return [...teams.values()].map(
    ({
      leadoutRiderIds,
      sprinterRiderIds,
      ...team
    }) => ({
      ...team,
      trainRiderIds: [
        ...leadoutRiderIds,
        ...sprinterRiderIds,
      ],
    })
  );
}

export type SprintVisualRosterTeam = {
  teamId: string;
  contenderRiderId: string;
  /** Extra official podium finishers must not disappear behind a teammate. */
  contenderRiderIds?: string[];
  leadoutRiderIds: string[];
  riderIds: string[];
};

/** Assign lanes independently of finish rank, without moving trains on replay. */
export function orderSprintVisualLanes({
  roster,
  seed,
}: {
  roster: readonly SprintVisualRosterTeam[];
  seed: string | number;
}): SprintVisualRosterTeam[] {
  const lanes = [...roster].sort((first, second) =>
    first.teamId < second.teamId ? -1 : first.teamId > second.teamId ? 1 : 0,
  );
  let state = getVisualHash(`${seed}:sprint-lanes`);
  for (let index = lanes.length - 1; index > 0; index -= 1) {
    // A local seeded generator keeps lane placement separate from race RNG.
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    const random = ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
    const target = Math.floor(random * (index + 1));
    [lanes[index], lanes[target]] = [lanes[target], lanes[index]];
  }
  return lanes;
}

export type MassSprintVisualPhase =
  | "trains"
  | "selection"
  | "leadout-release"
  | "duel"
  | "passage";

export type MassSprintVisualFrame = {
  phase: MassSprintVisualPhase;
  position: number;
  opacity: number;
  verticalOffset: number;
};

export function buildSprintVisualRoster({
  riders,
  favoriteRiderIds,
  maximumTeams = 10,
  requiredRiderIds = [],
}: {
  riders: readonly SprintVisualRider[];
  favoriteRiderIds: readonly string[];
  maximumTeams?: number;
  requiredRiderIds?: readonly string[];
}): SprintVisualRosterTeam[] {
  const riderById = new Map(riders.map((rider) => [rider.id, rider]));
  const requiredRiders = [...new Set(requiredRiderIds)]
    .map((riderId) => riderById.get(riderId))
    .filter((rider): rider is SprintVisualRider => Boolean(rider))
    .slice(0, 3);
  const requiredTeamIds = new Set(requiredRiders.map((rider) => rider.teamId));
  const visibleTeamLimit = Math.max(
    requiredTeamIds.size,
    Number.isFinite(maximumTeams)
      ? Math.min(10, Math.max(1, Math.ceil(maximumTeams)))
      : 10,
  );
  const selectedTeamIds = new Set<string>();
  const roster: SprintVisualRosterTeam[] = [];

  for (const contenderRiderId of favoriteRiderIds) {
    const contender = riderById.get(contenderRiderId);
    if (!contender || selectedTeamIds.has(contender.teamId)) continue;

    const leadoutRiderIds = riders
      .filter(
        (rider) =>
          rider.teamId === contender.teamId &&
          rider.role === "leadout" &&
          rider.id !== contenderRiderId
      )
      .slice(0, 2)
      .map((rider) => rider.id);

    roster.push({
      teamId: contender.teamId,
      contenderRiderId,
      leadoutRiderIds,
      riderIds: [...leadoutRiderIds, contenderRiderId],
    });
    selectedTeamIds.add(contender.teamId);
    if (roster.length >= visibleTeamLimit) break;
  }

  // Preserve the existing roster and its positions whenever the podium was
  // already represented. Only missing podium riders can expand/replace it.
  for (const rider of requiredRiders) {
    let team = roster.find((entry) => entry.teamId === rider.teamId);
    if (!team) {
      if (roster.length >= visibleTeamLimit) {
        for (let index = roster.length - 1; index >= 0; index -= 1) {
          if (!requiredTeamIds.has(roster[index].teamId)) {
            roster.splice(index, 1);
            break;
          }
        }
      }
      const leadoutRiderIds = riders
        .filter((candidate) =>
          candidate.teamId === rider.teamId &&
          candidate.role === "leadout" && candidate.id !== rider.id)
        .slice(0, 2)
        .map((candidate) => candidate.id);
      team = {
        teamId: rider.teamId,
        contenderRiderId: rider.id,
        leadoutRiderIds,
        riderIds: [...leadoutRiderIds, rider.id],
      };
      roster.push(team);
    }
    if (team.contenderRiderId !== rider.id) {
      const contenderIds = team.contenderRiderIds ?? [team.contenderRiderId];
      if (!contenderIds.includes(rider.id)) contenderIds.push(rider.id);
      team.contenderRiderIds = contenderIds;
    }
    // A rider who actually finished on the podium is not an expendable
    // leadout in the animation, even if that was their assigned race role.
    team.leadoutRiderIds = team.leadoutRiderIds.filter((id) => id !== rider.id);
    if (!team.riderIds.includes(rider.id)) team.riderIds.push(rider.id);
  }

  return roster;
}

export function getMassSprintVisualPhase(
  metersRemaining: number
): { phase: MassSprintVisualPhase; progress: number } {
  if (metersRemaining > 2_000) {
    return {
      phase: "trains",
      progress: clamp((5_000 - metersRemaining) / 3_000, 0, 1),
    };
  }
  if (metersRemaining > 700) {
    return {
      phase: "selection",
      progress: clamp((2_000 - metersRemaining) / 1_300, 0, 1),
    };
  }
  if (metersRemaining > 250) {
    return {
      phase: "leadout-release",
      progress: clamp((700 - metersRemaining) / 450, 0, 1),
    };
  }
  if (metersRemaining > 0) {
    return {
      phase: "duel",
      progress: clamp((250 - metersRemaining) / 250, 0, 1),
    };
  }
  return { phase: "passage", progress: 1 };
}

export function getMassSprintFinishPosition({
  contenderIndex,
  gapToWinnerSeconds,
  finishLinePosition,
}: {
  contenderIndex: number;
  gapToWinnerSeconds: number;
  finishLinePosition: number;
}) {
  if (contenderIndex <= 0) return finishLinePosition;

  const tireToBikeSpacing = Math.min(
    4.8,
    0.75 + contenderIndex * 0.95
  );
  const officialGapSpacing = Math.min(
    12,
    Math.max(0, gapToWinnerSeconds) * 0.9
  );

  return finishLinePosition - tireToBikeSpacing - officialGapSpacing;
}

export function getMassSprintVisualFrame({
  metersRemaining,
  teamIndex,
  teamCount,
  memberIndex,
  memberCount,
  contenderIndex,
  contenderCount,
  isLeadout,
  isDominantWinner,
  finalTargetPosition,
  visualSeed,
}: {
  metersRemaining: number;
  teamIndex: number;
  teamCount: number;
  memberIndex: number;
  memberCount: number;
  contenderIndex: number;
  contenderCount: number;
  isLeadout: boolean;
  isDominantWinner: boolean;
  finalTargetPosition: number;
  visualSeed: number;
}): MassSprintVisualFrame {
  const { phase, progress } = getMassSprintVisualPhase(metersRemaining);
  const centeredTeamIndex = (Math.max(1, teamCount) - 1) / 2 - teamIndex;
  const teamBias = centeredTeamIndex * 0.72;
  const formationOffset = Math.max(0, memberCount - memberIndex - 1) * 3.4;
  const favoriteBias = contenderIndex >= 0
    ? ((Math.max(1, contenderCount) - 1) / 2 - contenderIndex) * 0.55
    : 0;
  const verticalOffset =
    (memberIndex - (Math.max(1, memberCount) - 1) / 2) * 0.65;

  if (phase === "trains") {
    return {
      phase,
      position: 31 + progress * 8 + teamBias + formationOffset,
      opacity: 1,
      verticalOffset,
    };
  }

  if (phase === "selection") {
    return {
      phase,
      position:
        39 +
        progress * 13 +
        teamBias * (1 - progress * 0.45) +
        favoriteBias * progress +
        formationOffset * (1 - progress * 0.25),
      opacity: 1,
      verticalOffset,
    };
  }

  if (phase === "leadout-release") {
    if (isLeadout) {
      return {
        phase,
        position: 58 + formationOffset * 0.45 - progress * 9 + teamBias * 0.3,
        opacity: clamp(1 - progress * 0.72, 0.28, 1),
        verticalOffset: verticalOffset + progress * 3.2,
      };
    }
    return {
      phase,
      position: 53 + progress * 10 + favoriteBias * (0.5 + progress * 0.5),
      opacity: 1,
      verticalOffset,
    };
  }

  if (phase === "duel" && !isLeadout) {
    const seedPhase = ((Math.abs(visualSeed) + Math.max(0, contenderIndex) * 17) % 19) / 19;
    const suspense =
      Math.sin((progress * 2.15 + seedPhase) * Math.PI * 2) *
      Math.sin(progress * Math.PI) *
      1.45;
    const dominance = isDominantWinner
      ? Math.sin(progress * Math.PI) * 1.8
      : 0;
    return {
      phase,
      position:
        63 * (1 - progress) +
        finalTargetPosition * progress +
        suspense +
        dominance,
      opacity: 1,
      verticalOffset,
    };
  }

  if (isLeadout) {
    return {
      phase,
      position: 49 - progress * 4 + teamBias * 0.2,
      opacity: phase === "passage" ? 0 : clamp(0.28 - progress * 0.3, 0, 0.28),
      verticalOffset: verticalOffset + 3.2,
    };
  }

  return {
    phase,
    position: finalTargetPosition,
    opacity: 1,
    verticalOffset,
  };
}
export function buildSprintVisualBattle({
  riders,
  results,
  seed,
}: {
  riders: readonly SprintVisualBattleRider[];
  results: readonly SprintVisualResult[];
  seed: string | number;
}): SprintVisualBattle {
  const riderById = new Map(riders.map((rider) => [rider.id, rider]));
  const resultByRiderId = new Map(
    results.map((result) => [result.riderId, result])
  );
  const finishers = riders.filter(
    (rider) => resultByRiderId.get(rider.id)?.status === "finished"
  );
  const sprinters = finishers.filter((rider) =>
    isRaceSprinterRole(rider.role),
  );
  const candidatePool = sprinters.length >= 3 ? sprinters : finishers;
  const orderedCandidates = [...candidatePool].sort(
    (first, second) =>
      getSprintVisualStrength(
        second,
        resultByRiderId.get(second.id)?.energyAfter ?? 0
      ) -
      getSprintVisualStrength(
        first,
        resultByRiderId.get(first.id)?.energyAfter ?? 0
      )
  );
  const favorites = orderedCandidates.slice(0, 10);
  const winnerResult = results.find(
    (result) => result.status === "finished" && result.rank === 1
  );
  const winner = winnerResult
    ? riderById.get(winnerResult.riderId)
    : undefined;

  const podium = results
    .filter((result): result is SprintVisualResult & { rank: number } =>
      result.status === "finished" && result.rank !== null &&
      result.rank >= 1 && result.rank <= 3)
    .sort((first, second) => first.rank - second.rank)
    .map((result) => riderById.get(result.riderId))
    .filter((rider): rider is SprintVisualBattleRider => Boolean(rider));
  const podiumIds = new Set(podium.map((rider) => rider.id));
  for (const rider of podium) {
    if (favorites.some((favorite) => favorite.id === rider.id)) continue;
    if (favorites.length < 10) {
      favorites.push(rider);
    } else {
      for (let index = favorites.length - 1; index >= 0; index -= 1) {
        if (!podiumIds.has(favorites[index].id)) {
          favorites.splice(index, 1, rider);
          break;
        }
      }
    }
  }

  const wheelTargetByRiderId: Record<string, string> = {};
  favorites.forEach((rider, index) => {
    const hasOwnLeadout = riders.some(
      (candidate) =>
        candidate.teamId === rider.teamId &&
        candidate.role === "leadout"
    );
    if (hasOwnLeadout) return;

    const riderStrength = getSprintVisualStrength(
      rider,
      resultByRiderId.get(rider.id)?.energyAfter ?? 0
    );
    const hasLeadout = (candidate: SprintVisualBattleRider) =>
      riders.some(
        (teamMate) =>
          teamMate.teamId === candidate.teamId &&
          teamMate.role === "leadout"
      );
    const previousCandidates = favorites
      .slice(0, index)
      .filter((candidate) => candidate.teamId !== rider.teamId);
    const targetPool = [
      ...previousCandidates.filter(hasLeadout),
      ...favorites.filter(
        (candidate) =>
          candidate.id !== rider.id &&
          candidate.teamId !== rider.teamId &&
          hasLeadout(candidate)
      ),
      ...previousCandidates,
    ];
    const target = [...new Map(
      targetPool.map((candidate) => [candidate.id, candidate])
    ).values()].sort(
      (first, second) =>
        Math.abs(
          getSprintVisualStrength(
            first,
            resultByRiderId.get(first.id)?.energyAfter ?? 0
          ) - riderStrength
        ) -
        Math.abs(
          getSprintVisualStrength(
            second,
            resultByRiderId.get(second.id)?.energyAfter ?? 0
          ) - riderStrength
        )
    )[0];

    if (target) {
      wheelTargetByRiderId[rider.id] = target.id;
    }
  });
  let dominantWinnerId: string | null = null;
  if (winner) {
    const winnerStrength = getSprintVisualStrength(
      winner,
      winnerResult?.energyAfter ?? 0
    );
    const strongestOpponent = favorites
      .filter((favorite) => favorite.id !== winner.id)
      .reduce(
        (best, favorite) =>
          Math.max(
            best,
            getSprintVisualStrength(
              favorite,
              resultByRiderId.get(favorite.id)?.energyAfter ?? 0
            )
          ),
        Number.NEGATIVE_INFINITY
      );
    const strengthGap = winnerStrength - strongestOpponent;
    const exceptionalDay = getVisualHash(`${seed}:dominance`) % 5 === 0;
    if (strengthGap >= 5 || (strengthGap >= 2 && exceptionalDay)) {
      dominantWinnerId = winner.id;
    }
  }

  return {
    favoriteRiderIds: favorites.map((favorite) => favorite.id),
    wheelTargetByRiderId,
    dominantWinnerId,
  };
}

function getSprintVisualStrength(
  rider: SprintVisualBattleRider,
  energyAfter: number
) {
  return (
    rider.ratings.sprint * 0.68 +
    rider.ratings.acceleration * 0.2 +
    rider.ratings.resistance * 0.04 +
    energyAfter * 0.08 +
    (isRaceSprinterRole(rider.role) ? 3 : 0)
  );
}

function getVisualHash(value: string) {
  return [...value].reduce(
    (total, character) =>
      (total * 31 + character.charCodeAt(0)) >>> 0,
    7
  );
}

export function keepPassageWinnerVisible({
  orderedRiderIds,
  winnerRiderId,
  maximumVisibleRiders = 5,
}: {
  orderedRiderIds: string[];
  winnerRiderId: string | null;
  maximumVisibleRiders?: number;
}) {
  if (
    winnerRiderId === null ||
    !orderedRiderIds.includes(winnerRiderId)
  ) {
    return orderedRiderIds.slice(0, maximumVisibleRiders);
  }

  return [
    ...orderedRiderIds
      .filter((riderId) => riderId !== winnerRiderId)
      .slice(0, Math.max(0, maximumVisibleRiders - 1)),
    winnerRiderId,
  ];
}

export function getVisibleFinalBattleRiderIds(
  scenario: FinalBattleScenario,
  battleProgress: number
) {
  void battleProgress;
  return scenario.contenderIds;
}

export function getFinalReplayMeters({
  startedWithMeters,
  finalSegmentMeters,
  elapsedMs,
  playbackSpeed,
  approachDurationMs,
  lastKilometerDurationMs = FINAL_KILOMETER_DURATION_MS,
}: {
  startedWithMeters: number;
  finalSegmentMeters: number;
  elapsedMs: number;
  playbackSpeed: number;
  approachDurationMs: number;
  lastKilometerDurationMs?: number;
}) {
  const speed = Math.max(0.1, playbackSpeed);
  const lastKilometerStart = Math.min(1_000, startedWithMeters);
  const approachDistance = Math.max(
    0,
    startedWithMeters - lastKilometerStart
  );
  const fullApproachDistance = Math.max(
    1,
    finalSegmentMeters - 1_000
  );
  const currentApproachDurationMs =
    (approachDurationMs * approachDistance) /
    fullApproachDistance /
    speed;

  if (
    approachDistance > 0 &&
    elapsedMs < currentApproachDurationMs
  ) {
    const approachProgress = elapsedMs / currentApproachDurationMs;
    return Math.max(
      lastKilometerStart,
      Math.round(
        startedWithMeters - approachDistance * approachProgress
      )
    );
  }

  const remainingLastKilometerDurationMs =
    (lastKilometerDurationMs * lastKilometerStart) /
    1_000 /
    speed;
  const lastKilometerElapsedMs = Math.max(
    0,
    elapsedMs - currentApproachDurationMs
  );
  const lastKilometerProgress =
    remainingLastKilometerDurationMs > 0
      ? lastKilometerElapsedMs / remainingLastKilometerDurationMs
      : 1;

  return Math.max(
    0,
    Math.round(
      lastKilometerStart * (1 - lastKilometerProgress)
    )
  );
}

export function getFinalReplayFrame({
  startedWithMeters,
  startedWithPassageProgress = 0,
  finalSegmentMeters,
  elapsedMs,
  playbackSpeed,
  approachDurationMs,
  lastKilometerDurationMs = FINAL_KILOMETER_DURATION_MS,
  finishPassageDurationMs = FINAL_FINISH_PASSAGE_DURATION_MS,
  roadCamera = false,
}: {
  startedWithMeters: number;
  startedWithPassageProgress?: number;
  finalSegmentMeters: number;
  elapsedMs: number;
  playbackSpeed: number;
  approachDurationMs: number;
  lastKilometerDurationMs?: number;
  finishPassageDurationMs?: number;
  roadCamera?: boolean;
}) {
  // Keep the approach at the selected speed. Even at ×128 leave enough
  // screen time to see the last 100 m and the riders roll through the line.
  const straightMeters = roadCamera ? Math.min(startedWithMeters, 100) : 0;
  const straightMs = straightMeters * lastKilometerDurationMs / 1_000 / Math.max(.1, playbackSpeed);
  const cameraMs = Math.max(straightMs, straightMeters * 14);
  const winnerMs = getFinalReplayWinnerDurationMs({
    startedWithMeters, finalSegmentMeters, playbackSpeed, approachDurationMs, lastKilometerDurationMs,
  });
  const straightStart = Math.max(0, winnerMs - straightMs);
  const winnerPassageDurationMs = winnerMs + cameraMs - straightMs;
  const inStraight = straightMeters > 0 && elapsedMs >= straightStart;
  const metersRemaining = inStraight
    ? Math.max(0, straightMeters * (winnerPassageDurationMs - elapsedMs) / cameraMs)
    : getFinalReplayMeters({
        startedWithMeters,
        finalSegmentMeters,
        elapsedMs,
        playbackSpeed,
        approachDurationMs,
        lastKilometerDurationMs,
      });
  const finishPassageProgress = metersRemaining > 0
    ? 0
    : clamp(
        startedWithPassageProgress +
          Math.max(0, elapsedMs - winnerPassageDurationMs) /
            (finishPassageDurationMs / (roadCamera ? 1 : Math.max(0.1, playbackSpeed))),
        0,
        1
      );

  return {
    metersRemaining,
    finishPassageProgress,
    complete: metersRemaining <= 0 && finishPassageProgress >= 1,
  };
}

function getFinalReplayWinnerDurationMs({
  startedWithMeters,
  finalSegmentMeters,
  playbackSpeed,
  approachDurationMs,
  lastKilometerDurationMs,
}: {
  startedWithMeters: number;
  finalSegmentMeters: number;
  playbackSpeed: number;
  approachDurationMs: number;
  lastKilometerDurationMs: number;
}) {
  const speed = Math.max(0.1, playbackSpeed);
  const lastKilometerStart = Math.min(1_000, startedWithMeters);
  const approachDistance = Math.max(0, startedWithMeters - lastKilometerStart);
  const fullApproachDistance = Math.max(1, finalSegmentMeters - 1_000);
  const currentApproachDurationMs =
    (approachDurationMs * approachDistance) / fullApproachDistance / speed;
  const remainingLastKilometerDurationMs =
    (lastKilometerDurationMs * lastKilometerStart) / 1_000 / speed;

  return currentApproachDurationMs + remainingLastKilometerDurationMs;
}

export function getFinishTargetPosition({
  rank,
  hasFinished,
  finishLinePosition,
}: {
  rank: number;
  hasFinished: boolean;
  finishLinePosition: number;
}) {
  if (!hasFinished) {
    return finishLinePosition - 1.2 - (rank - 1) * 0.72;
  }

  return rank === 1
    ? finishLinePosition + 2.2
    : finishLinePosition - 0.3 - (rank - 2) * 1.05;
}

export function shouldWinnerCelebrate({
  metersRemaining,
  isPhotoFinish,
}: {
  metersRemaining: number;
  isPhotoFinish: boolean;
}) {
  return !isPhotoFinish && metersRemaining <= 12;
}

export function getFinishPassageDurationMs(
  maximumGapToWinnerSeconds: number
) {
  return Math.max(
    FINAL_FINISH_PASSAGE_DURATION_MS,
    (Math.max(0, maximumGapToWinnerSeconds) + 1) * 1_000
  );
}

export function getFinalApproachDisplayPosition({
  desiredPosition,
  metersRemaining,
  finishLinePosition,
  rank,
}: {
  desiredPosition: number;
  metersRemaining: number;
  finishLinePosition: number;
  rank: number;
}) {
  if (metersRemaining <= 0) {
    return rank <= 1
      ? finishLinePosition
      : Math.min(desiredPosition, finishLinePosition);
  }

  const approachProgress = clamp(
    (FINISH_LINE_REVEAL_METERS - metersRemaining) /
      FINISH_LINE_REVEAL_METERS,
    0,
    1
  );
  const smoothApproachProgress =
    approachProgress *
    approachProgress *
    (3 - 2 * approachProgress);
  const approachStartPosition = finishLinePosition - 24;
  const distanceSynchronizedLimit =
    approachStartPosition +
    (finishLinePosition - approachStartPosition) *
      smoothApproachProgress;

  return Math.min(
    desiredPosition,
    distanceSynchronizedLimit,
    finishLinePosition - 0.35
  );
}

export function getFinalGroupEntryPosition({
  groupGapSeconds,
  riderIndex,
  groupSize,
}: {
  groupGapSeconds: number;
  riderIndex: number;
  groupSize: number;
}) {
  const groupFront = 64 - Math.min(48, Math.max(0, groupGapSeconds) * 0.45);
  const ridersPerRow = Math.min(3, Math.max(1, groupSize));
  const safeRiderIndex = Math.max(0, riderIndex);
  const rowIndex = Math.floor(safeRiderIndex / ridersPerRow);
  const laneIndex = safeRiderIndex % ridersPerRow;
  const riderOffset = rowIndex * 5.8 + laneIndex * 3;

  return clamp(groupFront - riderOffset, 9, 82);
}

export function getFinalApproachPosition({
  rank,
  gapToWinnerSeconds,
  finishLinePosition,
}: {
  rank: number;
  gapToWinnerSeconds: number;
  finishLinePosition: number;
}) {
  if (rank <= 1) return finishLinePosition;

  const officialGapSpacing = Math.min(
    58,
    Math.max(0, gapToWinnerSeconds) * 0.46
  );
  const sameTimeRankSpacing = gapToWinnerSeconds <= 0
    ? Math.min(12, (rank - 1) * 1.2)
    : Math.min(10, (rank - 1) * 0.35);

  return clamp(
    finishLinePosition - 1.4 - officialGapSpacing - sameTimeRankSpacing,
    8,
    finishLinePosition - 1
  );
}

/**
 * Répartit un groupe de côté sur plusieurs profondeurs de route. Les écarts
 * sportifs restent portés par l’axe horizontal tandis que cette légère
 * alternance empêche les silhouettes de se masquer entre elles.
 */
export function getFinishLaneOffset({
  riderIndex,
  roadDepth,
}: {
  riderIndex: number;
  roadDepth: number;
}) {
  const laneRatios = [0, -0.36, 0.36, -0.12, -0.42, 0.42, 0.12] as const;
  return roadDepth * laneRatios[Math.abs(riderIndex) % laneRatios.length];
}

/**
 * Décale uniquement l'animation des coureurs classés dans la même seconde.
 * Le classement et les temps officiels ne changent pas : cet intervalle rend
 * simplement chaque passage lisible à 30 images par seconde, même avec la
 * transition CSS appliquée aux silhouettes.
 */
export function getFinishVisualCrossingTimeSeconds({
  rank,
  gapToWinnerSeconds,
  sameTimeOrderIndex,
}: {
  rank: number;
  gapToWinnerSeconds: number;
  sameTimeOrderIndex?: number;
}) {
  const visualOrderIndex =
    sameTimeOrderIndex ??
    (gapToWinnerSeconds === 0 ? Math.max(0, rank - 1) : 0);
  return (
    Math.max(0, gapToWinnerSeconds) +
    Math.max(0, visualOrderIndex) * SAME_TIME_FINISH_VISUAL_STEP_SECONDS
  );
}

export function getFinishSameTimeOrderIndex({
  rank,
  gapToWinnerSeconds,
  results,
}: {
  rank: number;
  gapToWinnerSeconds: number;
  results: ReadonlyArray<{
    rank: number | null;
    gapToWinnerSeconds: number;
  }>;
}) {
  return results.filter(
    (result) =>
      result.rank !== null &&
      result.rank < rank &&
      result.gapToWinnerSeconds === gapToWinnerSeconds
  ).length;
}

export function getFinishPassagePosition({
  approachPosition,
  rank,
  riderCount,
  gapToWinnerSeconds,
  maximumGapToWinnerSeconds,
  finishPassageProgress,
  finishLinePosition,
  winnerHasFinished,
  sameTimeOrderIndex,
}: {
  approachPosition: number;
  rank: number;
  riderCount: number;
  gapToWinnerSeconds: number;
  maximumGapToWinnerSeconds: number;
  finishPassageProgress: number;
  finishLinePosition: number;
  winnerHasFinished: boolean;
  sameTimeOrderIndex?: number;
}) {
  if (!winnerHasFinished) return approachPosition;
  const passageDurationSeconds =
    getFinishPassageDurationMs(maximumGapToWinnerSeconds) / 1_000;
  const elapsedSeconds =
    clamp(finishPassageProgress, 0, 1) * passageDurationSeconds;
  const crossingTimeSeconds = getFinishVisualCrossingTimeSeconds({
    rank,
    gapToWinnerSeconds,
    sameTimeOrderIndex,
  });
  const crossingAnimationSeconds = 0.45;
  const approachToLineProgress = crossingTimeSeconds <= 0
    ? 1
    : clamp(elapsedSeconds / crossingTimeSeconds, 0, 1);
  const afterLineProgress = clamp(
    (elapsedSeconds - crossingTimeSeconds) / crossingAnimationSeconds,
    0,
    1
  );
  const afterLinePosition =
    finishLinePosition +
    3.5 +
    Math.min(2.5, Math.max(0, riderCount - rank) * 0.18);
  const positionAtLine =
    approachPosition * (1 - approachToLineProgress) +
    finishLinePosition * approachToLineProgress;

  return clamp(
    positionAtLine * (1 - afterLineProgress) +
      afterLinePosition * afterLineProgress,
    8,
    92
  );
}

type SmallGroupFinishPositionInput = {
  riderIndex: number;
  riderCount: number;
  finalProgress: number;
  battleProgress: number;
  visualSeed: number;
  hasFinished: boolean;
  finishLinePosition: number;
  entryPositionOverride?: number;
  finishPositionOverride?: number;
};

/**
 * Place les coureurs d'un petit groupe sans préannoncer le verdict. Le groupe
 * part dans une formation compacte, puis converge progressivement vers les
 * écarts officiels. Une accélération courte et déterministe peut donner
 * l'impression d'une attaque, mais elle s'annule toujours avant la ligne.
 */
export function getSmallGroupFinishPosition({
  riderIndex,
  riderCount,
  finalProgress,
  battleProgress,
  visualSeed,
  hasFinished,
  finishLinePosition,
  entryPositionOverride,
  finishPositionOverride,
}: SmallGroupFinishPositionInput) {
  const safeRiderCount = Math.max(1, riderCount);
  const readableEntryPosition = entryPositionOverride ??
    getFinalGroupEntryPosition({
      groupGapSeconds: 0,
      riderIndex,
      groupSize: safeRiderCount,
    });
  const finishPosition = finishPositionOverride ??
    getFinishTargetPosition({
      rank: riderIndex + 1,
      hasFinished,
      finishLinePosition,
    });
  const separationProgress = smoothstep(clamp(battleProgress, 0, 1));
  const attackProgress = getSmallGroupAttackProgress({
    riderIndex,
    finalProgress,
    visualSeed,
  });
  const attackSeed = Math.abs(
    Math.trunc(visualSeed + riderIndex * 7_919),
  );
  const attackDistance =
    attackProgress * (1.1 + ((attackSeed >>> 8) % 15) / 10);

  return clamp(
    readableEntryPosition * (1 - separationProgress) +
      finishPosition * separationProgress +
      attackDistance,
    8,
    92
  );
}

export function getSmallGroupAttackProgress({
  riderIndex,
  finalProgress,
  visualSeed,
}: {
  riderIndex: number;
  finalProgress: number;
  visualSeed: number;
}) {
  const attackSeed = Math.abs(
    Math.trunc(visualSeed + riderIndex * 7_919),
  );
  if (attackSeed % 4 === 0) return 0;

  const attackStart = 0.14 + (attackSeed % 27) / 100;
  const attackDuration = 0.18 + ((attackSeed >>> 5) % 11) / 100;
  const attackEnd = Math.min(0.72, attackStart + attackDuration);
  const attackWindowProgress =
    (clamp(finalProgress, 0, 1) - attackStart) /
    Math.max(0.01, attackEnd - attackStart);
  if (attackWindowProgress <= 0 || attackWindowProgress >= 1) return 0;

  return Math.sin(attackWindowProgress * Math.PI) ** 2;
}

function smoothstep(value: number) {
  return value * value * (3 - 2 * value);
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}
