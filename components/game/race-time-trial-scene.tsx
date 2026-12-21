"use client";

import { memo, useMemo, useState, type CSSProperties } from "react";

import { SideRaceCyclist } from "@/components/game/race-cyclist-detailed";
import { RaceRoadChalk } from "@/components/game/race-road-chalk";
import { RaceRoadsideCrowd } from "@/components/game/race-roadside-crowd";
import { RaceRiderConditionTrigger } from "@/components/game/race-rider-condition";
import {
  RaceBiotopeForeground,
  RaceSceneryBackdrop,
} from "@/components/game/race-scenery-detailed";
import { RaceWeatherOverlay } from "@/components/game/race-weather-overlay";
import {
  getTimeTrialSplitIndexes,
  getTimeTrialSplitStandings,
  getTimeTrialStartIntervalSeconds,
  type getTimeTrialVisualFrame,
  selectSpacedTimeTrialUnits,
  type TimeTrialSplitStanding,
  type TimeTrialVisualFrameUnit,
  type TimeTrialVisualUnit,
} from "@/lib/game/race-time-trial-visual";
import type {
  RiderSimulationInput,
  StageSimulationInput,
  StageSimulationResult,
} from "@/lib/game/race-simulation";
import {
  DEFAULT_RACE_WORLD_FLOW_DURATION_SECONDS,
  getRaceRoadMarkingMotion,
} from "@/lib/game/race-visual-motion";
import { useRaceCamera } from "./use-race-camera";
import { RaceResultTeamJersey } from "./race-result-identity";
import type { RaceWeather } from "@/lib/game/race-weather";

export function RaceTimeTrialScene({
  input,
  simulation,
  riderById,
  displayedIndex,
  schedule,
  frame,
  isMoving,
  weather,
  favoriteNames,
}: {
  input: StageSimulationInput;
  simulation: StageSimulationResult;
  riderById: Map<string, RiderSimulationInput>;
  displayedIndex: number;
  schedule: TimeTrialVisualUnit[];
  frame: ReturnType<typeof getTimeTrialVisualFrame>;
  isMoving: boolean;
  weather: RaceWeather;
  favoriteNames: readonly string[];
}) {
  const roadMarkingMotion = getRaceRoadMarkingMotion({
    cycleDistance: 13,
    viewportDistance: 100,
    sceneryDurationSeconds: DEFAULT_RACE_WORLD_FLOW_DURATION_SECONDS,
  });
  const isAtStart = frame.raceElapsedSeconds === 0;
  const interval = getTimeTrialStartIntervalSeconds(
    schedule.length,
    input.stageType,
  );
  const isTeamTimeTrial = input.stageType === "team_time_trial";
  const activeUnits = isTeamTimeTrial
    ? frame.active.slice(0, 6)
    : selectSpacedTimeTrialUnits(frame.active);
  const captions = placeCaptions(activeUnits, isTeamTimeTrial);
  const front = activeUnits[0]?.progress ?? (frame.finished.length ? 1 : 0);
  const viewport = useRaceCamera(10 + Math.round(front * 5) * 16);
  const activeSegment = input.segments[displayedIndex] ?? input.segments[0];
  const teamPalettes = useMemo(() => getEngagedTeamPalettes(input.riders), [input.riders]);
  const splitIndexes = getTimeTrialSplitIndexes(simulation.timeline.length);
  const courseDistanceKm =
    simulation.timeline.at(-1)?.completedDistanceKm ??
    input.segments.reduce((total, segment) => total + segment.distanceKm, 0);
  const intermediateSplitMarkers = splitIndexes
    .filter((splitIndex) => splitIndex < simulation.timeline.length - 1)
    .map((splitIndex, markerIndex) => ({
      snapshot: simulation.timeline[splitIndex],
      label: markerIndex + 1,
      left:
        7 +
        (simulation.timeline[splitIndex].completedDistanceKm /
          Math.max(1, courseDistanceKm)) *
          86,
    }));

  return (
    <div data-time-trial-live={isTeamTimeTrial ? "team" : "individual"}>
      <div className="mt-4">
        <p className="mb-2 text-right text-[10px] font-bold text-[#8FA99D] lg:hidden">
          Glissez horizontalement pour suivre le chrono
        </p>
        <div
          ref={viewport}
          dir="rtl"
          role="region"
          aria-label="Visualisation du contre-la-montre"
          tabIndex={0}
          className="-mx-3 overflow-x-auto overscroll-x-contain px-3 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden"
        >
          <div
            dir="ltr"
            data-time-trial-initial-empty={isAtStart ? "true" : undefined}
            className="cm-race-visual-viewport relative h-80 min-w-[58rem] overflow-hidden rounded-3xl border border-white/10 bg-[linear-gradient(#8EC9D7_0_42%,#7FAB72_42%_100%)] shadow-inner shadow-black/30 lg:min-w-0"
          >
            <RaceSceneryBackdrop
              kind={activeSegment?.terrain === "climb" ? "forest" : "fields"}
              isMoving={isMoving}
              showSpectators={false}
            />
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full"
            >
              <path
                d="M0 43H100V46H0Z"
                fill="#C7B98D"
                data-road-edge="upper-grass"
              />
              <path d="M0 46H100V80H0Z" fill="#35453F" />
              <path
                d="M0 63H100"
                fill="none"
                stroke="rgba(255,255,255,0.72)"
                strokeWidth="0.8"
                strokeDasharray="7 6"
                data-road-flow-direction="right-to-left"
                data-road-marking-motion="world-synchronized"
                data-road-marking-horizontal-cycle={roadMarkingMotion.cycleDistance}
                className={isMoving ? "cm-race-road-marking-svg" : ""}
                style={
                  {
                    "--cm-race-road-marking-cycle-distance":
                      roadMarkingMotion.cycleDistance,
                    "--cm-race-road-marking-cycle-duration":
                      `${roadMarkingMotion.durationSeconds}s`,
                  } as CSSProperties
                }
              />
              <RaceRoadChalk
                show={activeSegment?.terrain === "climb"}
                favoriteNames={favoriteNames}
                roadLeft={46}
                roadRight={46}
                roadDepth={34}
                isMoving={isMoving}
              />
            </svg>
            <RaceBiotopeForeground
              kind={activeSegment?.terrain === "climb" ? "forest" : "fields"}
              roadLeftY={256}
              roadRightY={256}
              isMoving={isMoving}
            />
            <RaceRoadsideCrowd
              show
              isMoving={isMoving}
              roadLeftY={147}
              roadRightY={147}
              roadDepthY={109}
              terrain={activeSegment?.terrain ?? "flat"}
              teamPalettes={teamPalettes}
            />
            <RaceWeatherOverlay weather={weather} />

            <div className="absolute left-[7%] top-[43%] z-10 h-[40%] w-1 bg-[#F2C94C] shadow-[0_0_16px_rgba(242,201,76,0.5)]" />
            <span className="absolute left-[7%] top-[38%] z-20 -translate-x-1/2 rounded bg-[#F2C94C] px-2 py-1 text-[8px] font-black uppercase text-[#17261E]">
              Départ
            </span>
            <div className="absolute left-[93%] top-[43%] z-10 h-[40%] w-1.5 bg-[repeating-linear-gradient(0deg,#fff_0_6px,#17261E_6px_12px)]" />
            <span className="absolute left-[93%] top-[38%] z-20 -translate-x-1/2 rounded bg-white px-2 py-1 text-[8px] font-black uppercase text-[#17261E]">
              Arrivée
            </span>

            {intermediateSplitMarkers.map((marker) => (
              <div
                key={marker.snapshot.segmentNumber}
                aria-hidden="true"
                data-time-trial-split-line={marker.snapshot.segmentNumber}
                className="absolute top-[43%] z-[9] h-[40%] border-l border-dashed border-[#72D4B7]/75"
                style={{ left: `${marker.left}%` }}
              >
                <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded bg-[#102C28]/90 px-1.5 py-0.5 text-[7px] font-black text-[#9BE0CA]">
                  I{marker.label}
                </span>
              </div>
            ))}

            <div className="absolute left-4 top-4 z-30 max-w-[47%] rounded-xl bg-[#071A17]/90 px-3 py-2 backdrop-blur">
              <p className="text-[10px] font-black uppercase tracking-widest text-[#F2C94C]">
                {isTeamTimeTrial ? "Chrono par équipes" : "Chrono individuel"}
              </p>
              <p className="mt-1 text-[10px] font-bold text-[#C1D3CA]">
                {schedule.length} départs · toutes les {formatInterval(interval)}
              </p>
              <p className="mt-1 text-[9px] font-semibold text-[#9BB3A8]">
                Ordre inversé du général · pointages intermédiaires en direct
              </p>
            </div>

            <div className="absolute right-4 top-4 z-30 max-w-[43%] rounded-xl [overflow-wrap:anywhere] border border-white/15 bg-[#071A17]/90 px-3 py-2 text-right backdrop-blur">
              <p className="text-[9px] font-black uppercase tracking-widest text-[#9BE0CA]">
                Prochain départ
              </p>
              <p className="mt-0.5 text-sm font-black text-white">
                {frame.next?.label ?? "Tous partis"}
              </p>
              {frame.secondsUntilNext !== null ? (
                <p className="text-[10px] font-black tabular-nums text-[#F2C94C]">
                  -{formatCountdown(frame.secondsUntilNext)}
                </p>
              ) : null}
            </div>

            {activeUnits.map((unit, unitIndex) => {
              const left = 7 + unit.progress * 86;
              const riders = unit.riderIds
                .map((riderId) => riderById.get(riderId))
                .filter((rider): rider is RiderSimulationInput => Boolean(rider))
                .slice(0, isTeamTimeTrial ? 5 : 1);
              return (
                <div
                  key={unit.id}
                  data-time-trial-starter={unit.id}
                  data-time-trial-lane={isTeamTimeTrial ? "team" : "single-file"}
                  data-time-trial-pacing={
                    unit.pacingBias > 0.045
                      ? "fast-start"
                      : unit.pacingBias < -0.045
                        ? "negative-split"
                        : "even"
                  }
                  className="cm-race-motion-layer pointer-events-none absolute inset-0 z-20 transition-transform duration-300 ease-linear"
                  style={{
                    transform: `translate3d(${left}%, ${
                      isTeamTimeTrial ? 49 + (unitIndex % 3) * 8 : 55
                    }%, 0)`,
                  }}
                >
                  <div className="pointer-events-auto absolute left-0 top-0 h-14 w-[4.5rem] -translate-x-1/2">
                    {riders.map((rider, riderIndex) => (
                      <div
                        key={rider.id}
                        className="absolute"
                        style={{
                          left: `${riderIndex * -12}px`,
                          top: `${riderIndex * 3}px`,
                          zIndex: riders.length - riderIndex,
                        }}
                      >
                        <RaceRiderConditionTrigger rider={rider} className="block">
                          <SideRaceCyclist
                            rider={rider}
                            isMoving={isMoving}
                            className="h-11 w-[4.5rem]"
                            timeTrial
                            rearDiscWheel={hasDiscWheel(rider.id)}
                          />
                        </RaceRiderConditionTrigger>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            <div className="pointer-events-none absolute inset-0 z-[21]">
              {captions.map(({ unit, left, center, width }) => {
                const rider = riderById.get(unit.riderIds[0]);
                const color = rider?.teamJersey?.primaryColor ?? rider?.teamPrimaryColor ?? "#85DEC0";
                return (
                  <div
                    key={unit.id}
                    className="absolute inset-0 transition-transform duration-300 ease-linear"
                    style={{ transform: `translate3d(${center}%, 82%, 0)` }}
                  >
                    <svg aria-hidden="true" className="absolute bottom-full h-4 w-full overflow-visible" viewBox="0 0 100 16" preserveAspectRatio="none">
                      <path d={`M${left - center} 0L0 16`} stroke="#F8F5DA" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                    </svg>
                    <span
                      data-time-trial-caption={unit.id}
                      className="absolute left-0 -translate-x-1/2 rounded-lg border border-white/25 border-t-[3px] bg-[#0A211D]/95 px-1.5 py-1 text-center text-[11px] leading-tight font-bold text-white shadow-md [overflow-wrap:anywhere]"
                      style={{ width: `${width - 0.6}%`, borderTopColor: color }}
                    >
                      {unit.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {isAtStart ? (
              <div className="absolute inset-x-0 bottom-5 z-20 text-center text-[10px] font-black uppercase tracking-widest text-white/65">
                Route libre · premier coureur sur la rampe
              </div>
            ) : frame.active.length === 0 && frame.finished.length === schedule.length ? (
              <div className="absolute inset-x-0 bottom-5 z-20 text-center text-[10px] font-black uppercase tracking-widest text-[#FFF4C4]">
                Tous les concurrents ont terminé
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <TimeTrialSplitBoards
        splitIndexes={splitIndexes}
        simulation={simulation}
        schedule={schedule}
        raceElapsedSeconds={frame.raceElapsedSeconds}
        courseDistanceKm={courseDistanceKm}
        riderById={riderById}
        isTeamTimeTrial={isTeamTimeTrial}
      />
    </div>
  );
}

// The camera orders competitors from right to left. Keep their captions in
// that order, reserving room for the rest when several teams ride together.
function placeCaptions(units: readonly TimeTrialVisualFrameUnit[], isTeam: boolean) {
  const width = isTeam ? 16 : 12;
  let right = 99;
  return units.map((unit, index) => {
    const left = 7 + unit.progress * 86;
    const minCenter = 1 + width * (units.length - index - 0.5);
    const center = Math.max(minCenter, Math.min(left, right - width / 2));
    right = center - width / 2;
    return { unit, left, width, center };
  });
}

function TimeTrialSplitBoards({
  splitIndexes,
  simulation,
  schedule,
  raceElapsedSeconds,
  courseDistanceKm,
  riderById,
  isTeamTimeTrial,
}: {
  splitIndexes: number[];
  simulation: StageSimulationResult;
  schedule: readonly TimeTrialVisualUnit[];
  raceElapsedSeconds: number;
  courseDistanceKm: number;
  riderById: Map<string, RiderSimulationInput>;
  isTeamTimeTrial: boolean;
}) {
  const boards = splitIndexes.flatMap((splitIndex) => {
    const snapshot = simulation.timeline[splitIndex];
    if (!snapshot) return [];

    const recordedStandings = getTimeTrialSplitStandings({
      schedule,
      snapshot,
      raceElapsedSeconds,
      courseDistanceKm,
      limit: schedule.length,
    });
    return recordedStandings.length > 0
      ? [{
          splitIndex,
          snapshot,
          recordedCount: recordedStandings.length,
          standings: recordedStandings.slice(0, 20),
        }]
      : [];
  });

  if (boards.length === 0) {
    return (
      <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-xs font-semibold text-[#8FA99D]">
        Le premier tableau apparaîtra dès le passage du premier coureur au pointage.
      </div>
    );
  }

  return (
    <section
      aria-label="Tableaux des temps intermédiaires"
      className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] items-start gap-3.5 text-[#F6FBF8] tabular-nums"
    >
      {boards.map(({ splitIndex, snapshot, recordedCount, standings }) => (
        <TimeTrialSplitCard
          key={snapshot.segmentNumber}
          segmentNumber={snapshot.segmentNumber}
          isFinish={splitIndex === simulation.timeline.length - 1}
          splitPosition={splitIndexes.indexOf(splitIndex) + 1}
          distance={snapshot.completedDistanceKm}
          recordedCount={recordedCount}
          total={schedule.length}
          standings={standings}
          riderById={riderById}
          isTeamTimeTrial={isTeamTimeTrial}
        />
      ))}
    </section>
  );
}

const PAGE_SIZE = 5;

function TimeTrialSplitCard({
  segmentNumber, isFinish, splitPosition, distance, recordedCount, total,
  standings, riderById, isTeamTimeTrial,
}: {
  segmentNumber: number;
  isFinish: boolean;
  splitPosition: number;
  distance: number;
  recordedCount: number;
  total: number;
  standings: TimeTrialSplitStanding[];
  riderById: ReadonlyMap<string, RiderSimulationInput>;
  isTeamTimeTrial: boolean;
}) {
  const [page, setPage] = useState(0);
  const last = Math.floor((standings.length - 1) / PAGE_SIZE);
  const current = Math.min(page, last);
  const start = current * PAGE_SIZE;
  const title = isFinish ? "Temps à l’arrivée" : `Intermédiaire ${splitPosition}`;
  const pageButton = "flex min-h-9 min-w-10 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#1D3932] text-[#D3EBE1] hover:bg-[#275348] focus-visible:outline-2 focus-visible:outline-[#85DEC0] disabled:cursor-default disabled:opacity-35";

  return (
    <article
      aria-label={title}
      data-time-trial-split={segmentNumber}
      data-time-trial-recorded-count={recordedCount}
      className={`min-w-0 overflow-hidden rounded-2xl border bg-[#102721] ${isFinish ? "border-[#766838]" : "border-[#315049]"}`}
    >
      <header className={`border-b border-white/10 px-4 py-3 ${isFinish ? "bg-linear-to-r from-[#3D3C23] to-[#293423]" : "bg-linear-to-r from-[#1D4137] to-[#17362F]"}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <h4 className="text-base leading-tight font-extrabold tracking-tight">{title}</h4>
          <strong className={`text-sm font-extrabold ${isFinish ? "text-[#F6D361]" : "text-[#85DEC0]"}`}>
            Km {formatDistance(distance)}
          </strong>
        </div>
        <div className="mt-1 flex items-center gap-3 text-[11px] font-semibold text-[#BDD2CA]">
          <span>{recordedCount}/{total} {isTeamTimeTrial ? "équipes pointées" : "temps relevés"}</span>
          <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/25">
            <span className={`block h-full ${isFinish ? "bg-[#F6D361]" : "bg-[#85DEC0]"}`} style={{ width: `${100 * recordedCount / total}%` }} />
          </span>
        </div>
      </header>
      <ol className="divide-y divide-white/10 px-1.5 py-1" start={start + 1}>
        {standings.slice(start, start + PAGE_SIZE).map((standing, index) => (
          <TimeTrialSplitRow
            key={standing.id}
            rider={riderById.get(standing.riderIds[0] ?? "")}
            label={standing.label}
            rank={start + index + 1}
            isTeamTimeTrial={isTeamTimeTrial}
            elapsed={standing.elapsedTimeSeconds}
            gap={standing.gapToLeaderSeconds}
          />
        ))}
      </ol>
      {last > 0 && (
        <div className="flex items-center justify-center gap-3 border-t border-white/10 p-2 text-xs font-bold text-[#C9DED6]">
          <button type="button" className={pageButton} aria-label="Page précédente" disabled={current === 0} onClick={() => setPage(current - 1)}>
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="m12.5 4-6 6 6 6" /></svg>
          </button>
          <span className="min-w-20 text-center">{start + 1}–{Math.min(start + PAGE_SIZE, standings.length)} / {standings.length}</span>
          <button type="button" className={pageButton} aria-label="Page suivante" disabled={current === last} onClick={() => setPage(current + 1)}>
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="m7.5 4 6 6-6 6" /></svg>
          </button>
        </div>
      )}
    </article>
  );
}

// A camera tick need not render unchanged jerseys and identities again.
const TimeTrialSplitRow = memo(function TimeTrialSplitRow({
  rider, label, rank, isTeamTimeTrial, elapsed, gap,
}: {
  rider?: RiderSimulationInput;
  label: string;
  rank: number;
  isTeamTimeTrial: boolean;
  elapsed: number;
  gap: number;
}) {
  const identity = (
    <>
      {rider && <RaceResultTeamJersey identity={rider} teamName={rider.teamName} className="h-9 w-8" />}
      <span className="min-w-0 flex-1 text-left leading-tight [overflow-wrap:anywhere]">
        <strong className="block text-sm leading-tight font-bold text-[#FBFFFD]">
          {isTeamTimeTrial ? label : rider?.name ?? label}
        </strong>
        {!isTeamTimeTrial && rider && <span className="mt-0.5 block text-xs text-[#ACC6BD]">{rider.teamName}</span>}
      </span>
    </>
  );

  return (
    <li className="flex min-h-14 items-center gap-1 px-2 py-1">
      <span className={`w-5 shrink-0 text-xs font-extrabold ${rank === 1 ? "text-[#F6D361]" : "text-[#ACC6BD]"}`}>{rank}</span>
      {!isTeamTimeTrial && rider ? (
        <RaceRiderConditionTrigger rider={rider} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg p-1 hover:bg-[#204137] focus-visible:outline-2 focus-visible:outline-[#85DEC0]">
          {identity}
        </RaceRiderConditionTrigger>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-2 p-1">{identity}</span>
      )}
      <span className={`shrink-0 text-xs font-extrabold ${rank === 1 ? "text-[#F6D361]" : "text-[#B7D8CA]"}`}>
        {rank === 1 ? formatCountdown(Math.round(elapsed)) : gap === 0 ? "MT" : `+${formatGap(gap)}`}
      </span>
    </li>
  );
});

function getEngagedTeamPalettes(riders: readonly RiderSimulationInput[]) {
  return [
    ...new Map(
      riders.map((rider) => [
        rider.teamId,
        {
          teamId: rider.teamId,
          primaryColor:
            rider.teamJersey?.primaryColor ?? rider.teamPrimaryColor,
          secondaryColor:
            rider.teamJersey?.secondaryColor ?? rider.teamSecondaryColor,
        },
      ]),
    ).values(),
  ];
}

function hasDiscWheel(riderId: string) {
  return (
    [...riderId].reduce(
      (total, character) =>
        (total * 31 + character.charCodeAt(0)) >>> 0,
      19,
    ) % 3 !== 0
  );
}

function formatInterval(seconds: number) {
  return seconds >= 60 ? `${seconds / 60} min` : `${seconds} s`;
}

function formatCountdown(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function formatGap(seconds: number) {
  const rounded = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return minutes ? `${minutes}’${String(rest).padStart(2, "0")}”` : `${rest}”`;
}

function formatDistance(distance: number) {
  return Number.isInteger(distance) ? String(distance) : distance.toFixed(1);
}
