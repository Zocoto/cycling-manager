import { memo, useId, type CSSProperties } from "react";

import { getRaceCyclistJerseyVisual } from "@/components/game/race-cyclist";
import { SideRaceCyclist } from "@/components/game/race-cyclist-detailed";
import { RaceResultTeamJersey } from "@/components/game/race-result-identity";
import { RaceRiderConditionTrigger } from "@/components/game/race-rider-condition";
import {
  getRaceFormationBounds,
  getRaceGroupRiderSlots,
  type RaceGroupVisualFormation,
} from "@/lib/game/race-visual-layout";
import {
  getBreakawayVisualState,
  getRaceRiderDrift,
  getRaceRiderVisualEffort,
  isRacePelotonChasing,
} from "@/lib/game/race-visual-motion";
import type {
  RaceGroupSnapshot,
  RaceIncident,
  RacePrimeResult,
  RaceVisualFrame,
  RiderSimulationInput,
} from "@/lib/game/race-simulation";

import styles from "./race-group-formation.module.css";

export const RaceGroupFormation = memo(function RaceGroupFormation({
  group,
  riderIds,
  riderById,
  incidents,
  primeWinnerId,
  primeResult,
  isMoving,
  compact,
  primeSprintContenderIds = [],
  primeSprintProgress = null,
  frontDynamics,
  terrain = "flat",
  roadSlopeOffset = 0,
}: {
  group: RaceGroupSnapshot;
  riderIds: string[];
  riderById: Map<string, RiderSimulationInput>;
  incidents: RaceIncident[];
  primeWinnerId: string | null;
  primeResult: RacePrimeResult | null;
  isMoving: boolean;
  compact: boolean;
  primeSprintContenderIds?: string[];
  primeSprintProgress?: number | null;
  frontDynamics?: RaceVisualFrame["frontDynamics"];
  terrain?: "flat" | "climb" | "descent";
  roadSlopeOffset?: number;
}) {
  const breakawayVisualState = getBreakawayVisualState(frontDynamics);
  const groupSprintContenderIds = primeSprintContenderIds.filter((riderId) =>
    riderIds.includes(riderId),
  );
  const isPrimeSprintBattle =
    primeSprintProgress !== null && groupSprintContenderIds.length >= 2;
  const formation: RaceGroupVisualFormation = isPrimeSprintBattle
    ? "prime-sprint"
    : group.type === "breakaway"
      ? breakawayVisualState === "fractured"
        ? "bunch"
        : "breakaway-line"
      : group.type === "peloton"
        ? "peloton-front"
        : "bunch";
  const orderedRiderIds = orderFormationRiderIds({
    riderIds,
    riderById,
    formation,
    primeSprintContenderIds: groupSprintContenderIds,
    activeRelayRiderIds:
      group.type === "breakaway"
        ? (frontDynamics?.activeRelayRiderIds ?? [])
        : [],
  });
  const slots = getRaceGroupRiderSlots({
    riderIds: orderedRiderIds,
    compact,
    formation,
    chasing: formation === "peloton-front" && isRacePelotonChasing(frontDynamics),
  });
  const bounds = getRaceFormationBounds(slots, compact);
  const incidentByRiderId = new Map(
    incidents.flatMap((incident) =>
      incident.riderIds.map((riderId) => [riderId, incident] as const),
    ),
  );

  const visible = orderedRiderIds.slice(0, slots.length);
  const captionId =
    (primeWinnerId && visible.includes(primeWinnerId) ? primeWinnerId : null) ??
    visible.find((id) => incidentByRiderId.has(id)) ??
    visible[0];
  const captionRider = riderById.get(captionId);
  const hiddenCount = group.riderIds.length - slots.length;
  const hasRelayLane = formation === "breakaway-line" && slots.length > 1 &&
    frontDynamics?.activeRelayRiderIds.includes(visible[0]);
  // Use container width so the bikes track the actual road grade, even when
  // the viewport scrolls horizontally. Keep the rider caption horizontal.
  const grade = (-roadSlopeOffset * 0.02).toFixed(4);

  return (
    <div
      data-race-group-motion={isMoving ? "rolling" : "paused"}
      data-race-group-formation={formation}
      data-race-prime-sprint={isPrimeSprintBattle ? "active" : undefined}
      data-race-breakaway-state={
        group.type === "breakaway" ? breakawayVisualState : undefined
      }
      className={`relative overflow-visible ${
        formation === "breakaway-line"
          ? compact
            ? "h-20 w-40"
            : "h-24 w-60"
          : formation === "peloton-front"
            ? compact
              ? "h-20 w-36"
              : "h-24 w-52"
            : formation === "prime-sprint"
              ? compact
                ? "h-24 w-40"
                : "h-24 w-52"
              : compact
                ? "h-20 w-28"
                : "h-24 w-44"
      }`}
    >
      {isPrimeSprintBattle && isMoving ? (
        <span
          aria-hidden="true"
          className="absolute -right-10 top-0 h-14 w-32 opacity-75 cm-prime-sprint-wind-lines"
        />
      ) : null}
      <div
        className={styles.grade}
        style={{ transform: `rotate(atan2(calc(${grade} * (18rem - 2px)), 100cqw))` }}
      >
        {visible.map((riderId, riderIndex) => {
          const rider = riderById.get(riderId);
          const slot = slots[riderIndex];
          if (!rider || !slot) return null;

          const riderIncident = incidentByRiderId.get(riderId) ?? null;
          const incidentRider = riderIncident !== null;
          const primeContenderIndex = groupSprintContenderIds.indexOf(riderId);
          const visualEffort = getRaceRiderVisualEffort({
            riderId,
            role: rider.role,
            group,
            frontDynamics,
          });
          const drift = getRaceRiderDrift({ riderId, compact, effort: visualEffort, terrain });
          const weaveStyle = {
            "--cm-rider-weave-x": `${drift.x}px`,
            "--cm-rider-weave-y": `${drift.y}px`,
            animationDelay: `${drift.delayMs}ms`,
            animationDuration: `${drift.durationMs}ms`,
          } as CSSProperties;
          const incidentStyle = {
            "--cm-crash-angle": `${riderIndex % 2 === 0 ? -68 : 62}deg`,
            animationDelay: `${Math.min(0.24, riderIndex * 0.035)}s`,
          } as CSSProperties;
          const incidentMotionClass = !riderIncident
            ? ""
            : riderIncident.type === "crash_individual" ||
                riderIncident.type === "crash_mass"
              ? isMoving
                ? "cm-race-rider-crash"
                : "cm-race-rider-crash-still"
              : riderIncident.type === "puncture"
                ? isMoving
                  ? "cm-race-rider-mechanical"
                  : "cm-race-rider-mechanical-still"
                : isMoving
                  ? "cm-race-rider-crosswind"
                  : "";
          const ridesStanding =
            terrain === "climb" &&
            isMoving &&
            !incidentRider &&
            (visualEffort === "relay" || visualEffort === "chase") &&
            (riderIndex === 0 ||
              stableCyclistPoseHash(`${group.id}:${riderId}`) % 5 === 0);

          return (
            <span
              key={riderId}
              className={styles.slot}
              data-race-relay-lane={hasRelayLane && riderIndex === 0 ? "front" : undefined}
              style={{
                zIndex: slot.zIndex,
                transform: `translate(${slot.offsetX}px, ${slot.offsetY}px) translateX(${-bounds.center}px) scale(${slot.scale})`,
              }}
            >
              <span
                data-race-rider-weave={isMoving ? "active" : "still"}
                data-prime-sprint-contender={
                  primeContenderIndex >= 0 ? primeContenderIndex + 1 : undefined
                }
                data-race-rider-effort={visualEffort}
                data-race-rider-climbing-pose={
                  ridesStanding ? "standing" : "seated"
                }
                className={`relative block cm-race-rider-effort-${visualEffort} ${isMoving ? "cm-race-rider-weave" : ""} ${
                  isMoving && primeContenderIndex >= 0
                    ? "cm-prime-sprint-contender"
                    : ""
                }`}
                style={weaveStyle}
              >
                <span
                  data-race-rider-incident={riderIncident?.type}
                  className={`relative block origin-bottom ${incidentMotionClass}`}
                  style={incidentRider ? incidentStyle : undefined}
                >
                  <RaceRiderConditionTrigger rider={rider} className="block">
                    <SideRaceCyclist
                      rider={rider}
                      isMoving={isMoving}
                      effort={visualEffort}
                      ridingPose={ridesStanding ? "standing" : "seated"}
                      className={compact ? "h-10 w-16" : "h-11 w-[4.5rem]"}
                    />
                  </RaceRiderConditionTrigger>
                  {riderIncident &&
                  (riderIncident.type === "crash_individual" ||
                    riderIncident.type === "crash_mass") &&
                  riderIndex % 2 === 0 ? (
                    <span
                      aria-hidden="true"
                      data-race-loose-wheel="crash"
                      className={`absolute bottom-1 left-1 block h-3 w-3 rounded-full border-2 border-[#17261E] ${
                        isMoving ? "cm-race-loose-wheel" : "-translate-x-3 -translate-y-1"
                      }`}
                    />
                  ) : null}
                  {riderIncident?.type === "puncture" ? (
                    <span
                      aria-hidden="true"
                      data-race-mechanical-spark="puncture"
                      className="absolute bottom-1 left-1 h-2 w-2 rounded-full border border-[#F2C94C] bg-[#EF5B65]/80"
                    />
                  ) : null}
                </span>
              </span>
            </span>
          );
        })}
      </div>
      {captionRider ? (
        <RaceFormationCaption
          rider={captionRider}
          hiddenCount={hiddenCount}
          top={Math.min(78, bounds.bottom + (hasRelayLane ? 14 : 5))}
          compact={compact}
          winner={captionId === primeWinnerId}
          mountain={primeResult?.prime.type === "mountain"}
          incident={incidentByRiderId.has(captionId)}
          sprint={groupSprintContenderIds.includes(captionId)}
        />
      ) : null}
    </div>
  );
}, (a, b) => {
  // Gaps, energy and pressures are interpolated every frame. Re-render the
  // bikes only when those values cross a visual threshold or the roster changes.
  if (
    a.riderById !== b.riderById ||
    a.group.id !== b.group.id ||
    a.group.type !== b.group.type ||
    a.group.riderIds.length !== b.group.riderIds.length ||
    a.compact !== b.compact ||
    a.isMoving !== b.isMoving ||
    a.terrain !== b.terrain ||
    a.roadSlopeOffset !== b.roadSlopeOffset ||
    a.primeWinnerId !== b.primeWinnerId ||
    a.primeResult?.prime.type !== b.primeResult?.prime.type ||
    (a.primeSprintProgress != null) !== (b.primeSprintProgress != null) ||
    !sameRiders(a.primeSprintContenderIds, b.primeSprintContenderIds) ||
    !sameRiders(a.riderIds, b.riderIds) ||
    (a.incidents !== b.incidents && (a.incidents.length > 0 || b.incidents.length > 0))
  ) return false;
  if (a.group.type === "breakaway") {
    return getBreakawayVisualState(a.frontDynamics) === getBreakawayVisualState(b.frontDynamics) &&
      sameRiders(a.frontDynamics?.activeRelayRiderIds, b.frontDynamics?.activeRelayRiderIds);
  }
  if (a.group.type === "peloton") {
    return isRacePelotonChasing(a.frontDynamics) === isRacePelotonChasing(b.frontDynamics);
  }
  return Boolean(a.frontDynamics) === Boolean(b.frontDynamics);
});

function sameRiders(a?: readonly string[], b?: readonly string[]) {
  return a === b || Boolean(a && b && a.length === b.length && a.every((id, i) => id === b[i]));
}

// A single, unscaled caption avoids overprinting neighbouring rider names.
function RaceFormationCaption({
  rider,
  top,
  hiddenCount,
  compact,
  winner,
  mountain,
  incident,
  sprint,
}: {
  rider: RiderSimulationInput;
  top: number;
  hiddenCount: number;
  compact: boolean;
  winner: boolean;
  mountain: boolean;
  incident: boolean;
  sprint: boolean;
}) {
  const visual = getRaceCyclistJerseyVisual(rider);
  const name = getRiderShortName(rider.name);
  return (
    <div
      data-race-formation-caption={rider.id}
      style={{ top }}
      className={`${styles.caption} ${compact ? "max-w-32" : "max-w-44"} ${
        winner ? "bg-[#F2C94C] text-[#17261E]"
          : incident ? "bg-[#A82E39] text-white"
          : sprint ? "bg-[#0B4A3B] text-white" : "bg-[#071A17]/90 text-white"
      }`}
    >
      <RaceRiderConditionTrigger rider={rider} className="flex min-w-0 items-center gap-1">
        {visual.status === "team" && rider.teamJersey?.status === "sponsored" ? (
          <RaceResultTeamJersey identity={rider} teamName={rider.teamName} className="-my-0.5 size-4" />
        ) : (
          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3 shrink-0">
            <path d="M5 1q3 3 6 0l4.5 3-2 4-1.5-1v8H4V7L2.5 8l-2-4Z" fill={visual.primaryColor} stroke="#fff" strokeWidth="0.9" />
            <path d="M4.5 9h7v3h-7Z" fill={visual.secondaryColor} />
          </svg>
        )}
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {winner ? `${mountain ? "GPM" : "SI"} · ${name}` : sprint ? `Sprint · ${name}` : name}
        </span>
      </RaceRiderConditionTrigger>
      {hiddenCount > 0 ? (
        <span className="shrink-0 border-l border-current/30 pl-1.5 tabular-nums">+{hiddenCount}</span>
      ) : null}
    </div>
  );
}

export function RaceSupportConvoy({
  left,
  top,
  primaryColor,
  secondaryColor,
  isMoving,
  showSecondCar,
}: {
  left: number;
  top: number;
  primaryColor: string;
  secondaryColor: string;
  isMoving: boolean;
  showSecondCar: boolean;
}) {
  return (
    <div
      data-race-support-convoy="true"
      data-race-road-anchor="wheels"
      className="pointer-events-none absolute z-[9] -translate-x-1/2 -translate-y-[79%]"
      style={{ left: `${left}%`, top: `${top}%` }}
    >
      <RaceSupportCar
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        isMoving={isMoving}
        label="Voiture sportive de l’équipe"
        variant="team"
      />
      {showSecondCar ? (
        <div className="absolute -left-24 top-3 scale-[0.76] opacity-90">
          <RaceSupportCar
            primaryColor="#243B35"
            secondaryColor="#F2C94C"
            isMoving={isMoving}
            label="Voiture de l’organisation"
            variant="organization"
          />
        </div>
      ) : null}
    </div>
  );
}

export function RaceDepartureFormation({
  riderIds,
  riderById,
  isMoving,
}: {
  riderIds: string[];
  riderById: Map<string, RiderSimulationInput>;
  isMoving: boolean;
}) {
  const visibleRiderIds = riderIds.slice(0, 8);
  const slots = getRaceGroupRiderSlots({
    riderIds: visibleRiderIds,
    compact: false,
  });
  const bounds = getRaceFormationBounds(slots, false);

  return (
    <div
      data-race-group-formation="departure"
      className="relative h-24 w-44 overflow-visible"
    >
      {visibleRiderIds.map((riderId, index) => {
        const rider = riderById.get(riderId);
        const slot = slots[index];
        if (!rider || !slot) return null;

        return (
          <span
            key={riderId}
            className="absolute left-1/2 top-0 origin-top-left"
            style={{
              zIndex: slot.zIndex,
              transform: `translate(${slot.offsetX - bounds.center}px, ${slot.offsetY}px) scale(${slot.scale})`,
            }}
          >
            <SideRaceCyclist
              rider={rider}
              isMoving={isMoving}
              className="h-11 w-[4.5rem]"
            />
          </span>
        );
      })}
      {riderIds.length > visibleRiderIds.length ? (
        <span className="absolute bottom-0 right-0 z-20 grid h-7 w-7 place-items-center rounded-full border border-white/30 bg-[#071A17] text-[8px] font-black text-white shadow-lg">
          +{riderIds.length - visibleRiderIds.length}
        </span>
      ) : null}
    </div>
  );
}

function RaceSupportCar({
  primaryColor,
  secondaryColor,
  isMoving,
  label,
  variant,
}: {
  primaryColor: string;
  secondaryColor: string;
  isMoving: boolean;
  label: string;
  variant: "team" | "organization";
}) {
  const visualId = `support-car-${useId().replace(/:/g, "")}`;

  return (
    <svg
      viewBox="0 0 154 72"
      role="img"
      aria-label={label}
      data-race-support-car={variant}
      data-race-car-direction="right"
      data-race-car-front="right"
      className={`h-14 w-36 drop-shadow-xl ${
        isMoving ? "cm-support-car" : ""
      }`}
    >
      <defs>
        <linearGradient id={`${visualId}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={secondaryColor} stopOpacity="0.72" />
          <stop offset="0.22" stopColor={primaryColor} />
          <stop offset="1" stopColor={primaryColor} />
        </linearGradient>
        <linearGradient id={`${visualId}-glass`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F4FAF8" />
          <stop offset="0.45" stopColor="#A9C5C0" />
          <stop offset="1" stopColor="#4F6D68" />
        </linearGradient>
        <linearGradient id={`${visualId}-chrome`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F7FBF9" />
          <stop offset="0.45" stopColor="#7D9189" />
          <stop offset="1" stopColor="#263A33" />
        </linearGradient>
        <pattern id={`${visualId}-paint-flake`} width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="0.7" cy="0.8" r="0.18" fill="#FFFFFF" opacity="0.38" />
          <circle cx="2.2" cy="2.1" r="0.15" fill="#071A17" opacity="0.24" />
        </pattern>
      </defs>
      <ellipse cx="78" cy="64" rx="66" ry="4.5" fill="rgba(5,17,14,0.2)" />
      <path
        d="M8 53 14 40q2-5 8-6l27-5 13-15q3-4 9-4h34q6 0 10 5l17 18 11 4q6 2 7 8l1 9-7 5h-14a14 14 0 0 0-27 0H52a14 14 0 0 0-27 0H12q-5-1-4-6Z"
        fill={`url(#${visualId}-body)`}
        stroke="#EAF1ED"
        strokeWidth="1.05"
        strokeLinejoin="round"
      />
      <path
        d="m55 29 11-14q2-2 6-2h12v17Zm32-16h15q4 0 7 4l13 14H87Z"
        fill={`url(#${visualId}-glass)`}
        stroke="#DCE8E2"
        strokeWidth="1.2"
      />
      <g data-race-car-detail="visible-crew">
        <circle cx="75" cy="21" r="4.1" fill="#C98F69" stroke="#50382F" strokeWidth="0.65" />
        <path d="M69 30q2-8 7-8t7 8" fill="#173A31" opacity="0.9" />
        <circle cx="102" cy="22" r="3.8" fill="#8F5D43" stroke="#4C3328" strokeWidth="0.65" />
        <path d="M96 30q2-7 6-7t7 7" fill="#233F54" opacity="0.92" />
      </g>
      <path d="M86 13v18M112 21l10 10" stroke="#425E59" strokeWidth="1.05" />
      <path d="M58 27q24-9 58 1" fill="none" stroke="#FFFFFF" strokeWidth="1.15" opacity="0.28" />
      <path d="M18 39h119v17H18Z" fill={`url(#${visualId}-paint-flake)`} opacity="0.2" data-race-car-texture="metallic-paint" />
      <path d="M18 39h119" stroke={secondaryColor} strokeWidth="1.45" opacity="0.95" />
      <path d="M55 30 50 55m37-24v25m38-24 5 18" fill="none" stroke="#142720" strokeWidth="0.65" opacity="0.62" />
      <path d="M61 39h17m17 0h16" stroke="#F3F7F5" strokeWidth="0.7" strokeLinecap="round" opacity="0.82" />
      <path d="M68 35h7m26 0h7" stroke="#18332A" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M120 28h8l6 4h-12" fill={primaryColor} stroke="#DCE8E2" strokeWidth="0.75" strokeLinejoin="round" />
      <path d="M12 41h9v5h-8" fill="#E4545E" stroke="#F5CFD2" strokeWidth="0.55" />
      <rect x="135" y="40" width="10" height="5" rx="2.3" fill="#FFF3B5" stroke="#EAF1ED" strokeWidth="0.55" />
      <path d="M146 48h5v7h-8" fill="none" stroke="#DCE8E2" strokeWidth="0.8" strokeLinecap="round" />
      <path d="M148 39h12" stroke="#FFF3B5" strokeWidth="1.1" strokeLinecap="round" opacity="0.42" />
      <path d="M148 40.5h5m-5 3h6" stroke="#FFF3B5" strokeWidth="0.7" strokeLinecap="round" opacity="0.78" />
      <path d="M10 51h9m117 0h13M64 54h28" stroke="#12231D" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M17 49h5m118-2h7" stroke="#E8F0EC" strokeWidth="0.55" />
      <path d="M67 17q9 5 16 12M91 15q10 7 18 15" stroke="#E7F3EF" strokeWidth="0.55" opacity="0.55" data-race-car-detail="windshield-reflection" />
      <path d="M71 29 63 25m43 5 9-4" stroke="#263D36" strokeWidth="0.72" data-race-car-detail="windshield-wipers" />
      <path d="M51 31 42 34l2 4 9-2m73-4 10 2-2 4-8-2" fill={primaryColor} stroke="#E4ECE8" strokeWidth="0.62" data-race-car-detail="side-mirrors" />
      <path d="M70 43h8m19 0h8" stroke="#DCE5E1" strokeWidth="0.65" strokeLinecap="round" data-race-car-detail="door-handles" />
      <g data-race-car-detail="team-door-panel">
        <rect x="60" y="42" width="52" height="10" rx="2.5" fill={secondaryColor} stroke="#FFFDF4" strokeWidth="0.9" />
        <text x="86" y="49.2" textAnchor="middle" fontSize="5.2" fontWeight="900" letterSpacing="0.65" fill="#17261E">
          {variant === "team" ? "ÉQUIPE" : "COURSE"}
        </text>
      </g>
      <path d="M137 47h11v5h-13" fill={`url(#${visualId}-chrome)`} stroke="#0E1D18" strokeWidth="0.48" data-race-car-detail="front-grille" />
      <path d="M140 49h6m-6 1.6h6" stroke="#17261E" strokeWidth="0.35" />
      <rect x="121" y="53" width="18" height="4.5" rx="1" fill="#F5F6EF" stroke="#263A34" strokeWidth="0.5" data-race-car-detail="license-plate" />
      <text x="130" y="56.3" textAnchor="middle" fontSize="2.8" fontWeight="800" fill="#214C72">COURSE</text>
      <path d="M93 9V1m0 0q3 1 5 3" stroke="#263832" strokeWidth="0.75" data-race-car-detail="radio-aerial" />

      <g data-race-car-roof-rack="detailed" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M54 10h68M61 6v7m53-7v7" stroke="#17261E" strokeWidth="1.75" />
        <g data-race-car-roof-bike="one" stroke="#17261E">
          <circle cx="64" cy="5" r="5.4" strokeWidth="1.25" />
          <circle cx="88" cy="5" r="5.4" strokeWidth="1.25" />
          <path d="M64 5 72-3l6 8H64l7-12 10 1 7 11M72-3h6m3-3 4-4m-1 0h6" stroke={secondaryColor} strokeWidth="1.55" />
        </g>
        <g data-race-car-roof-bike="two" stroke="#17261E" opacity="0.9">
          <circle cx="91" cy="6" r="4.8" strokeWidth="1.15" />
          <circle cx="113" cy="6" r="4.8" strokeWidth="1.15" />
          <path d="M91 6 99-1l5 7H91l7-11 9 1 6 10M99-1h5m3-3 4-4m-1 0h5" stroke="#EAF1ED" strokeWidth="1.35" />
        </g>
      </g>

      {[38, 116].map((wheelX) => (
        <g
          key={wheelX}
          data-race-car-wheel="fine"
          data-race-car-wheel-animation={isMoving ? "running" : "paused"}
        >
          <circle cx={wheelX} cy="57" r="10.6" fill="#101714" stroke="#26352F" strokeWidth="1.1" />
          <path d={`M${wheelX - 8.2} 50.3q8.2-5.2 16.4 0M${wheelX - 9.8} 57q9.8 3.1 19.6 0`} fill="none" stroke="#54625D" strokeWidth="0.42" strokeDasharray="1.2 1" opacity="0.72" data-race-car-detail="tire-tread" />
          <circle cx={wheelX} cy="57" r="6.4" fill="#8B9A93" stroke="#E2EBE6" strokeWidth="0.75" />
          <circle cx={wheelX} cy="57" r="4.8" fill="#44564F" stroke="#BECBC5" strokeWidth="0.45" data-race-car-detail="brake-disc" />
          <g
            data-race-car-wheel-rotor="centered"
            className={isMoving ? "cm-race-car-wheel" : ""}
          >
            <path
              d={`M${wheelX - 5.4} 57h10.8M${wheelX} 51.6v10.8`}
              stroke="#D8E2DD"
              strokeWidth="0.55"
            />
            <path
              d={`M${wheelX - 3.8} 53.2l7.6 7.6M${wheelX + 3.8} 53.2l-7.6 7.6`}
              stroke="#D8E2DD"
              strokeWidth="0.55"
            />
          </g>
          <circle cx={wheelX} cy="57" r="2" fill="#24342E" />
        </g>
      ))}
    </svg>
  );
}

function orderFormationRiderIds({
  riderIds,
  riderById,
  formation,
  primeSprintContenderIds,
  activeRelayRiderIds,
}: {
  riderIds: string[];
  riderById: Map<string, RiderSimulationInput>;
  formation: RaceGroupVisualFormation;
  primeSprintContenderIds: string[];
  activeRelayRiderIds: string[];
}) {
  if (formation === "prime-sprint") {
    const contenders = primeSprintContenderIds.filter((riderId) =>
      riderIds.includes(riderId),
    );
    return [
      ...contenders,
      ...riderIds.filter((riderId) => !contenders.includes(riderId)),
    ];
  }

  const activeRelays = activeRelayRiderIds.filter((riderId) =>
    riderIds.includes(riderId),
  );
  if (activeRelays.length > 0) {
    return [
      ...activeRelays,
      ...riderIds.filter((riderId) => !activeRelays.includes(riderId)),
    ];
  }

  if (formation !== "peloton-front") return riderIds;

  const workers = riderIds
    .filter((riderId) => {
      const role = riderById.get(riderId)?.role;
      return role === "domestique" || role === "leadout";
    })
    .slice(0, 3);
  return [
    ...workers,
    ...riderIds.filter((riderId) => !workers.includes(riderId)),
  ];
}

function getRiderShortName(name: string) {
  return name.trim().replace(/^\S+\s+/, "");
}

function stableCyclistPoseHash(value: string) {
  return [...value].reduce(
    (total, character) =>
      (total * 31 + character.charCodeAt(0)) >>> 0,
    17,
  );
}
