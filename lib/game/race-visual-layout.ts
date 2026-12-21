export type RaceGroupRiderSlot = {
  offsetX: number;
  offsetY: number;
  scale: number;
  zIndex: number;
};

export type RaceGroupVisualFormation =
  | "bunch"
  | "breakaway-line"
  | "peloton-front"
  | "prime-sprint";

const comfortableSlots = [
  { offsetX: 42, offsetY: 6, scale: 0.9, zIndex: 8 },
  { offsetX: 17, offsetY: 0, scale: 0.82, zIndex: 4 },
  { offsetX: 20, offsetY: 27, scale: 0.93, zIndex: 10 },
  { offsetX: -8, offsetY: 12, scale: 0.86, zIndex: 6 },
  { offsetX: -11, offsetY: 34, scale: 0.96, zIndex: 12 },
  { offsetX: -39, offsetY: 2, scale: 0.78, zIndex: 2 },
  { offsetX: -39, offsetY: 25, scale: 0.88, zIndex: 7 },
  { offsetX: -61, offsetY: 32, scale: 0.94, zIndex: 11 },
] as const;
const compactSlots = [
  { offsetX: 27, offsetY: 3, scale: 0.77, zIndex: 6 },
  { offsetX: 7, offsetY: 0, scale: 0.72, zIndex: 3 },
  { offsetX: 5, offsetY: 20, scale: 0.8, zIndex: 8 },
  { offsetX: -16, offsetY: 8, scale: 0.74, zIndex: 4 },
  { offsetX: -18, offsetY: 27, scale: 0.83, zIndex: 9 },
] as const;
const compactPelotonFrontSlots = [
  { offsetX: 44, offsetY: 7, scale: 0.8, zIndex: 9 },
  { offsetX: 19, offsetY: 8, scale: 0.77, zIndex: 8 },
  { offsetX: -8, offsetY: 0, scale: 0.7, zIndex: 3 },
  { offsetX: -10, offsetY: 21, scale: 0.79, zIndex: 7 },
  { offsetX: -36, offsetY: 10, scale: 0.73, zIndex: 5 },
] as const;
const pelotonFrontSlots = [
  { offsetX: 61, offsetY: 8, scale: 0.9, zIndex: 12 },
  { offsetX: 34, offsetY: 8, scale: 0.86, zIndex: 11 },
  { offsetX: 8, offsetY: 9, scale: 0.83, zIndex: 10 },
  { offsetX: -20, offsetY: 1, scale: 0.78, zIndex: 4 },
  { offsetX: -18, offsetY: 25, scale: 0.9, zIndex: 9 },
  { offsetX: -47, offsetY: 12, scale: 0.83, zIndex: 6 },
  { offsetX: -69, offsetY: 0, scale: 0.76, zIndex: 2 },
  { offsetX: -70, offsetY: 30, scale: 0.91, zIndex: 8 },
] as const;
const compactPrimeSprintSlots = [
  { offsetX: 52, offsetY: 0, scale: 0.86, zIndex: 12 },
  { offsetX: 43, offsetY: 15, scale: 0.86, zIndex: 13 },
  { offsetX: 33, offsetY: 30, scale: 0.86, zIndex: 14 },
  { offsetX: -8, offsetY: 8, scale: 0.72, zIndex: 4 },
  { offsetX: -31, offsetY: 24, scale: 0.78, zIndex: 7 },
] as const;
const primeSprintSlots = [
  { offsetX: 67, offsetY: 0, scale: 0.96, zIndex: 14 },
  { offsetX: 55, offsetY: 16, scale: 0.96, zIndex: 15 },
  { offsetX: 42, offsetY: 32, scale: 0.96, zIndex: 16 },
  { offsetX: 4, offsetY: 9, scale: 0.82, zIndex: 6 },
  { offsetX: -18, offsetY: 27, scale: 0.88, zIndex: 8 },
  { offsetX: -39, offsetY: 3, scale: 0.78, zIndex: 3 },
  { offsetX: -54, offsetY: 24, scale: 0.84, zIndex: 7 },
  { offsetX: -75, offsetY: 34, scale: 0.88, zIndex: 9 },
] as const;

export function getRaceGroupRiderSlots({
  riderIds,
  compact,
  formation = "bunch",
  chasing = false,
}: {
  riderIds: readonly string[];
  compact: boolean;
  formation?: RaceGroupVisualFormation;
  chasing?: boolean;
}): RaceGroupRiderSlot[] {
  const count = Math.min(riderIds.length, compact ? 5 : 8);
  const slots =
    formation === "prime-sprint"
      ? compact ? compactPrimeSprintSlots : primeSprintSlots
      : formation === "peloton-front"
        ? compact ? compactPelotonFrontSlots : pelotonFrontSlots
        : compact ? compactSlots : comfortableSlots;

  // Stretch small groups to a wheel's length. Filling only the first slots
  // of a full bunch used to stack a duo on one side of its nameplate.
  if (formation === "breakaway-line" || (count <= 3 && formation !== "prime-sprint")) {
    const line = formation === "breakaway-line" || chasing;
    const step = Math.min(compact ? 44 : 62, (compact ? 92 : 165) / Math.max(1, count - 1));
    return riderIds.slice(0, count).map((riderId, index) => ({
      offsetX: (compact ? 46 : 58) - index * step + (stableVisualHash(riderId) % 3 - 1) * 0.75,
      offsetY: line ? 10 - (index % 2) * 2 : [11, 0, 20][index],
      scale: (compact ? 0.83 : 0.94) - index * 0.02,
      zIndex: line ? 10 - index : [8, 4, 10][index],
    }));
  }

  return riderIds.slice(0, count).map((riderId, index) => {
    const slot = slots[index];
    // Pull the workers forward under pressure, leaving the bunch in their wake.
    const stretch = formation === "peloton-front" && chasing
      ? Math.max(0, (compact ? 2 : 3) - index) * (compact ? 3 : 5)
      : 0;
    return {
      ...slot,
      offsetX: slot.offsetX + stretch + (stableVisualHash(riderId) % 5) - 2,
    };
  });
}

// Slot origins are the top-left corners of scaled bikes, not wheel centres.
export function getRaceFormationBounds(slots: readonly RaceGroupRiderSlot[], compact: boolean) {
  const bikeWidth = compact ? 64 : 72;
  const bikeHeight = compact ? 40 : 44;
  let left = Infinity;
  let right = -Infinity;
  let bottom = 0;
  for (const slot of slots) {
    left = Math.min(left, slot.offsetX);
    right = Math.max(right, slot.offsetX + bikeWidth * slot.scale);
    bottom = Math.max(bottom, slot.offsetY + bikeHeight * slot.scale);
  }
  return {
    center: slots.length ? (left + right) / 2 : 0,
    bottom: Math.ceil(bottom),
  };
}

export function getIntermediateSprintVisualProgress({
  primeType,
  segmentProgress,
}: {
  primeType: "intermediate_sprint" | "mountain" | null;
  segmentProgress: number;
}) {
  if (
    primeType !== "intermediate_sprint" ||
    segmentProgress < 0.34 ||
    segmentProgress > 0.64
  ) {
    return null;
  }

  return Math.max(0, Math.min(1, (segmentProgress - 0.34) / 0.3));
}

export function getRaceGroupDisplayLabel({
  type,
  riderCount,
  gapToLeaderSeconds,
  fallbackLabel,
}: {
  type: "breakaway" | "chase" | "peloton" | "dropped" | "time_trial";
  riderCount: number;
  gapToLeaderSeconds: number;
  fallbackLabel: string;
}) {
  if (type !== "peloton" || riderCount >= 12) return fallbackLabel;

  return gapToLeaderSeconds <= 0
    ? "Groupe de tête"
    : "Groupe principal";
}

const RACE_ROAD_FORMATION_DEPTH_RATIO = 0.06;

export function getRaceRoadFormationTop({
  roadLeft,
  roadRight,
  roadDepth,
  horizontalPosition,
}: {
  roadLeft: number;
  roadRight: number;
  roadDepth: number;
  horizontalPosition: number;
}) {
  const clampedHorizontalPosition = Math.max(
    0,
    Math.min(100, horizontalPosition),
  );

  return (
    roadLeft +
    (roadRight - roadLeft) * (clampedHorizontalPosition / 100) +
    roadDepth * RACE_ROAD_FORMATION_DEPTH_RATIO
  );
}

export function getRaceRoadSlopeOffset(gradientPct: number) {
  const direction = Math.sign(gradientPct);
  const magnitude = Math.min(18, Math.abs(gradientPct));
  const emphasizedMagnitude =
    magnitude <= 6
      ? magnitude
      : 6 + (magnitude - 6) * 2.2;

  return direction * Math.min(17.5, emphasizedMagnitude);
}

export type RareClimbSprinterSupporterRun = {
  side: "upper" | "lower";
  phase: number;
};

export function getRareClimbSprinterSupporterRun({
  visualSeed,
  segmentNumber,
  terrain,
  averageGradientPct,
  segmentProgress,
  hasSprinter,
}: {
  visualSeed: string | number;
  segmentNumber: number;
  terrain: "flat" | "climb" | "descent";
  averageGradientPct: number;
  segmentProgress: number;
  hasSprinter: boolean;
}): RareClimbSprinterSupporterRun | null {
  if (
    terrain !== "climb" ||
    averageGradientPct < 5 ||
    !hasSprinter
  ) {
    return null;
  }

  const eventSeed = stableVisualHash(
    `${visualSeed}:${segmentNumber}:sprinter-supporter-run`,
  );
  if (eventSeed % 5 !== 0) return null;

  const windowStart = 0.14 + ((eventSeed >>> 5) % 57) / 100;
  const windowDuration = 0.085;
  const windowEnd = windowStart + windowDuration;
  if (segmentProgress < windowStart || segmentProgress > windowEnd) {
    return null;
  }

  return {
    side: (eventSeed >>> 12) % 2 === 0 ? "upper" : "lower",
    phase: Math.max(
      0,
      Math.min(1, (segmentProgress - windowStart) / windowDuration),
    ),
  };
}

export function shouldShowRaceRoadMarkings(
  surface: "asphalt" | "cobbles",
) {
  return surface === "asphalt";
}

export function shouldShowRaceSupportCars(groupCount: number) {
  return groupCount > 0 && groupCount <= 3;
}

function stableVisualHash(value: string) {
  return [...value].reduce(
    (total, character) =>
      (total * 31 + character.charCodeAt(0)) >>> 0,
    17,
  );
}
