import type {
  RaceGroupSnapshot,
  RaceRole,
  RaceVisualFrame,
} from "./race-simulation";

export type RaceRiderVisualEffort =
  | "steady"
  | "relay"
  | "chase"
  | "sheltered";

export type RaceVisualMotionIntensity = "calm" | "controlled" | "urgent";

export const DEFAULT_RACE_WORLD_FLOW_DURATION_SECONDS = 18;

export function getRaceRoadMarkingMotion({
  cycleDistance,
  viewportDistance,
  sceneryDurationSeconds = DEFAULT_RACE_WORLD_FLOW_DURATION_SECONDS,
}: {
  cycleDistance: number;
  viewportDistance: number;
  sceneryDurationSeconds?: number;
}) {
  const safeCycleDistance = Math.max(0.01, cycleDistance);
  const safeViewportDistance = Math.max(0.01, viewportDistance);
  const safeSceneryDurationSeconds = Math.max(
    0.01,
    sceneryDurationSeconds,
  );

  return {
    cycleDistance: safeCycleDistance,
    durationSeconds:
      safeSceneryDurationSeconds *
      (safeCycleDistance / safeViewportDistance),
  };
}

export function isRacePelotonChasing(frontDynamics?: RaceVisualFrame["frontDynamics"]) {
  return Boolean(frontDynamics && frontDynamics.chasePressure >= 0.58);
}

// Keep cadence and phase tied to the rider across changes of wheel.
// Effort affects the excursion only, avoiding phase jumps when a relay ends.
export function getRaceRiderDrift({
  riderId,
  effort,
  compact,
  terrain,
}: {
  riderId: string;
  effort: RaceRiderVisualEffort;
  compact: boolean;
  terrain: "flat" | "climb" | "descent";
}) {
  let seed = 17;
  for (let index = 0; index < riderId.length; index++) {
    seed = Math.imul(seed ^ riderId.charCodeAt(index), 16777619) >>> 0;
  }
  const pulling = effort === "relay" || effort === "chase";
  const reach = pulling ? 5 : effort === "sheltered" ? 2 : 3;
  return {
    x: (reach + (seed % 4) * 0.25) * (compact ? 0.75 : 1),
    y: terrain === "climb" ? 1.65 : terrain === "descent" ? 0.55 : 1,
    durationMs: 3700 + (seed >>> 9) % 1800,
    delayMs: -((seed >>> 3) % 3500),
  };
}

export function getRaceRiderVisualEffort({
  riderId,
  role,
  group,
  frontDynamics,
}: {
  riderId: string;
  role: RaceRole;
  group: Pick<RaceGroupSnapshot, "type">;
  frontDynamics?: RaceVisualFrame["frontDynamics"];
}): RaceRiderVisualEffort {
  if (!frontDynamics) return "steady";

  if (group.type === "breakaway") {
    return frontDynamics.activeRelayRiderIds.includes(riderId)
      ? "relay"
      : "sheltered";
  }
  if (group.type === "chase") return "chase";
  if (
    group.type === "peloton" &&
    isRacePelotonChasing(frontDynamics) &&
    (role === "domestique" || role === "leadout")
  ) {
    return "chase";
  }

  return "steady";
}

export function getRaceVisualMotionProfile(
  frontDynamics?: RaceVisualFrame["frontDynamics"],
) {
  if (!frontDynamics) {
    return {
      intensity: "controlled" as const,
      sceneryDurationSeconds: DEFAULT_RACE_WORLD_FLOW_DURATION_SECONDS,
    };
  }

  const urgency = Math.max(
    frontDynamics.chasePressure,
    frontDynamics.breakawayCooperation * 0.9,
  );
  if (urgency >= 0.72) {
    return {
      intensity: "urgent" as const,
      sceneryDurationSeconds: 13.5,
    };
  }
  if (
    frontDynamics.chasePressure <= 0.3 &&
    frontDynamics.breakawayCooperation <= 0.46
  ) {
    return {
      intensity: "calm" as const,
      sceneryDurationSeconds: 22,
    };
  }

  return {
    intensity: "controlled" as const,
    sceneryDurationSeconds: DEFAULT_RACE_WORLD_FLOW_DURATION_SECONDS,
  };
}

export function getBreakawayVisualState(
  frontDynamics?: RaceVisualFrame["frontDynamics"],
) {
  if (!frontDynamics) return "legacy" as const;
  if (frontDynamics.breakawayCooperation >= 0.69) return "organized" as const;
  if (frontDynamics.breakawayCooperation <= 0.36) return "fractured" as const;
  return "rotating" as const;
}
