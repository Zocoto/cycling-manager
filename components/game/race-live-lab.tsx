"use client";

import {
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import { SideRaceCyclist, TopRaceCyclist } from "@/components/game/race-cyclist-detailed";
import {
  RaceDepartureFormation,
  RaceGroupFormation,
  RaceSupportConvoy,
} from "@/components/game/race-group-formation";
import { RaceFavoritesPanel } from "@/components/game/race-favorites-panel";
import { RaceMediaConvoy } from "@/components/game/race-media-convoy";
import { RaceRoadChalk } from "@/components/game/race-road-chalk";
import { RaceRoadsideCrowd } from "@/components/game/race-roadside-crowd";
import {
  RaceRiderConditionProvider,
  RaceRiderConditionTrigger,
} from "@/components/game/race-rider-condition";
import { RaceTimeTrialScene } from "@/components/game/race-time-trial-scene";
import { FinishRoadsideInfrastructure } from "@/components/game/race-scenery";
import {
  RaceBiotopeForeground,
  RaceSceneryBackdrop,
} from "@/components/game/race-scenery-detailed";
import { RaceStageProfile } from "@/components/game/race-stage-profile";
import {
  RaceWeatherBadge,
  RaceWeatherOverlay,
} from "@/components/game/race-weather-overlay";
import type { RaceCalendarEdition, RaceCalendarStage } from "@/lib/game/race-calendar";
import {
  buildSprintVisualBattle,
  buildSprintVisualRoster,
  FINISH_LINE_REVEAL_METERS,
  getMassSprintFinishPosition,
  getMassSprintVisualFrame,
  getMassSprintVisualPhase,
  getFinalApproachDisplayPosition,
  getFinalApproachPosition,
  getFinalGroupEntryPosition,
  getFinalReplayFrame,
  getFinishPassageDurationMs,
  getFinishPassagePosition,
  getFinishSameTimeOrderIndex,
  getFinishVisualCrossingTimeSeconds,
  getFinishLaneOffset,
  getSmallGroupAttackProgress,
  getSmallGroupFinishPosition,
  getVisibleFinalBattleRiderIds,
  orderSprintVisualLanes,
  shouldWinnerCelebrate,
} from "@/lib/game/race-finish-visual";
import {
  buildRaceFavorites,
  buildTeamTimeTrialFavorites,
  getFrozenRaceFavoriteRiders,
} from "@/lib/game/race-favorites";
import { buildRaceGapLine } from "@/lib/game/race-gap-line";
import { prioritizeOwnRaceGroupRiders } from "@/lib/game/race-group-display";
import {
  getRiderEnergyAtDistance,
  getRiderTourWearAtDistance,
} from "@/lib/game/race-rider-condition";
import {
  buildTimeTrialStartSchedule,
  getTimeTrialVisualFrame,
} from "@/lib/game/race-time-trial-visual";
import {
  getIntermediateSprintVisualProgress,
  getRareClimbSprinterSupporterRun,
  getRaceGroupDisplayLabel,
  getRaceRoadFormationTop,
  getRaceRoadSlopeOffset,
  shouldShowRaceRoadMarkings,
  shouldShowRaceSupportCars,
} from "@/lib/game/race-visual-layout";
import {
  getRaceGroupLayoutDensity,
  getStageLiveState,
  shouldHideRaceGaps,
} from "@/lib/game/race-live";
import {
  applyRaceVisualFrame,
  getRaceVisualFrameAtProgress,
  getRaceVisualFrameForSegment,
  getRaceVisualTimeline,
} from "@/lib/game/race-live-visual";
import {
  DEFAULT_RACE_WORLD_FLOW_DURATION_SECONDS,
  getRaceRoadMarkingMotion,
  getRaceVisualMotionProfile,
} from "@/lib/game/race-visual-motion";
import {
  buildOfficialStageRaceStandings,
  getOfficialStageSimulationContext,
  type LockedOfficialStageSimulation,
} from "@/lib/game/official-race-simulation";
import { useSynchronizedRaceClock } from "@/lib/game/use-synchronized-race-clock";
import {
  buildRaceReplayTiming,
  isRaceReplaySpeed,
  RACE_REPLAY_SPEEDS,
  type RaceReplaySpeed,
} from "@/lib/game/race-replay-timing";
import {
  getFinalBattleScenario,
  getLeadingFinishGroupRiderIds,
  isRaceSprinterRole,
  isMassGroupFinish,
  RACE_ROLE_LABELS,
  type RaceGroupSnapshot,
  type RaceIncident,
  type RacePrimeResult,
  type RaceVisualFrame,
  type RiderSimulationInput,
  type StageRaceStandings,
  type StageSimulationResult,
} from "@/lib/game/race-simulation";
import {
  getRaceSceneryKind,
  getTeamMonogram,
  shouldShowRaceSpectators,
} from "@/lib/game/race-visuals";
import {
  getRaceStageWeatherSeed,
  getRaceWeather,
  getStageSeasonGameYear,
  type RaceWeather,
} from "@/lib/game/race-weather";

type LabTab = "live" | "classification" | "rules";
const RACE_RENDER_FRAME_INTERVAL_MS = 1_000 / 30;
const FINISH_MEDIA_GROUP_POSITIONS = [58, 76] as const;
const EMPTY_OWN_RIDER_IDS: ReadonlySet<string> = new Set();

export function RaceLiveLab({
  edition,
  stage,
  mode,
  nowIso,
  lockedSimulations = [],
  onReplayStartAction,
  standingsOverride = null,
  standingsBeforeStageOverride = null,
}: {
  edition: RaceCalendarEdition;
  stage: RaceCalendarStage;
  mode: "live" | "replay";
  nowIso: string;
  lockedSimulations?: LockedOfficialStageSimulation[];
  onReplayStartAction?: () => Promise<boolean>;
  standingsOverride?: StageRaceStandings | null;
  standingsBeforeStageOverride?: StageRaceStandings | null;
}) {
  const officialSimulationContext = useMemo(
    () =>
      getOfficialStageSimulationContext({
        edition,
        stageId: stage.id,
        lockedSimulations,
      }),
    [edition, lockedSimulations, stage.id]
  );
  const { input, simulation } = officialSimulationContext;
  const replayTiming = useMemo(
    () => buildRaceReplayTiming(simulation, input.segments),
    [simulation, input.segments],
  );
  const tourStandings =
    standingsOverride ?? officialSimulationContext.standings;
  const standingsBeforeStage =
    standingsBeforeStageOverride ??
    officialSimulationContext.standingsBeforeStage;
  const favoriteRiders = useMemo(
    () =>
      getFrozenRaceFavoriteRiders(
        edition,
        lockedSimulations,
        stage.id,
      ),
    [edition, lockedSimulations, stage.id]
  );
  const chalkFavoriteNames = useMemo(
    () => {
      if (stage.stageType === "team_time_trial") {
        return buildTeamTimeTrialFavorites({
          stage,
          riders: favoriteRiders,
          limit: 3,
        }).map((favorite) => favorite.team.name);
      }

      return buildRaceFavorites({
        edition: {
          raceFormat: "one_day",
          stages: [stage],
          engagedRiders: favoriteRiders,
        },
        riders: favoriteRiders,
        limit: 3,
      }).map(
        (favorite) =>
          favorite.rider.name.trim().split(/\s+/).at(-1) ??
          favorite.rider.name,
      );
    },
    [favoriteRiders, stage],
  );
  const chalkTeamNames = useMemo(
    () =>
      [...new Set(input.riders.map((rider) => rider.teamName.trim()))]
        .filter(Boolean)
        .slice(0, 8),
    [input.riders],
  );
  const timeTrialInput = useMemo(() => {
    if (
      input.generalClassification ||
      edition.raceFormat !== "stage_race"
    ) {
      return input;
    }
    const orderedStages = [...edition.stages].sort(
      (first, second) =>
        first.stageNumber - second.stageNumber ||
        first.id.localeCompare(second.id),
    );
    const selectedIndex = orderedStages.findIndex(
      (candidate) => candidate.id === stage.id,
    );
    if (selectedIndex <= 0) return input;
    const lockedByStageId = new Map(
      lockedSimulations.map((locked) => [locked.stageId, locked]),
    );
    const previousRuns = orderedStages
      .slice(0, selectedIndex)
      .map((candidate) => {
        const simulation = lockedByStageId.get(candidate.id)?.simulation;
        return simulation ? { stage: candidate, simulation } : null;
      })
      .filter(
        (candidate): candidate is {
          stage: RaceCalendarStage;
          simulation: StageSimulationResult;
        } => candidate !== null,
      );
    if (previousRuns.length === 0) return input;
    return {
      ...input,
      generalClassification:
        buildOfficialStageRaceStandings(previousRuns).general,
    };
  }, [edition.raceFormat, edition.stages, input, lockedSimulations, stage.id]);
  const timeTrialSchedule = useMemo(
    () => input.stageType === "road"
      ? []
      : buildTimeTrialStartSchedule({ input: timeTrialInput, simulation }),
    [input.stageType, timeTrialInput, simulation],
  );
  const raceWeather =
    input.weather ??
    getRaceWeather(
      getRaceStageWeatherSeed({
        seasonGameYear: getStageSeasonGameYear(stage),
        raceEditionId: edition.id,
        stageId: stage.id,
      }),
    );
  const [activeIndex, setActiveIndex] = useState(0);
  const [replaySegmentProgress, setReplaySegmentProgress] = useState(0);
  const replaySegmentProgressRef = useRef(0);
  const [isPlaying, setIsPlaying] = useState(mode === "live");
  const replayStartRequested = useRef(false);
  const [playbackSpeed, setPlaybackSpeed] =
    useState<RaceReplaySpeed>(1);
  const [finalMetersRemaining, setFinalMetersRemaining] = useState(
    () => Math.round((stage.segments.at(-1)?.distanceKm ?? 0) * 1_000)
  );
  const finalMetersRemainingRef = useRef(finalMetersRemaining);
  const [finishPassageProgress, setFinishPassageProgress] = useState(0);
  const finishPassageProgressRef = useRef(0);
  const [tab, setTab] = useState<LabTab>("live");
  const clock = useSynchronizedRaceClock(nowIso, 250);
  const riderById = useMemo(
    () => new Map(simulation.resolvedRiders.map((rider) => [rider.id, rider])),
    [simulation.resolvedRiders]
  );
  const ownRiderIds = useMemo(
    () => new Set(edition.currentTeamRiderIds ?? []),
    [edition.currentTeamRiderIds],
  );
  const liveState = getStageLiveState(stage, clock);
  const visualTimeline = useMemo(
    () => getRaceVisualTimeline(simulation),
    [simulation]
  );
  const liveVisualFrame =
    liveState.status === "live"
      ? getRaceVisualFrameAtProgress(visualTimeline, liveState.progress)
      : visualTimeline.at(-1) ?? null;
  const liveIndex =
    liveVisualFrame?.sourceTimelineIndex ?? simulation.timeline.length - 1;
  const displayedIndex = mode === "live" ? liveIndex : activeIndex;
  const snapshot = simulation.timeline[displayedIndex];
  const replayVisualFrame = getRaceVisualFrameForSegment({
    timeline: visualTimeline,
    sourceTimelineIndex: activeIndex,
    progress: replaySegmentProgress,
    segmentStartDistanceKm: simulation.timeline[activeIndex - 1]?.completedDistanceKm ?? 0,
  });
  const displayedVisualFrame =
    mode === "live" ? liveVisualFrame : replayVisualFrame;
  const visualSnapshot = applyRaceVisualFrame(
    snapshot,
    displayedVisualFrame,
  );

  useEffect(() => {
    finalMetersRemainingRef.current = finalMetersRemaining;
  }, [finalMetersRemaining]);

  useEffect(() => {
    replaySegmentProgressRef.current = replaySegmentProgress;
  }, [replaySegmentProgress]);

  useEffect(() => {
    finishPassageProgressRef.current = finishPassageProgress;
  }, [finishPassageProgress]);

  useEffect(() => {
    if (mode !== "replay" || !isPlaying) return;
    if (activeIndex >= simulation.timeline.length - 1) return;

    const startedAt = window.performance.now();
    const startedProgress = replaySegmentProgressRef.current;
    const fullDurationMs = replayTiming.segmentDurationsMs[activeIndex] / playbackSpeed;
    let animationFrame = 0;
    let lastRenderedAt = startedAt - RACE_RENDER_FRAME_INTERVAL_MS;
    const renderFrame = (now: number) => {
      if (now - lastRenderedAt < RACE_RENDER_FRAME_INTERVAL_MS) {
        animationFrame = window.requestAnimationFrame(renderFrame);
        return;
      }
      lastRenderedAt = now;
      const progress = Math.min(
        1,
        startedProgress + (now - startedAt) / fullDurationMs
      );
      replaySegmentProgressRef.current = progress;
      setReplaySegmentProgress(progress);

      if (progress >= 1) {
        replaySegmentProgressRef.current = 0;
        setReplaySegmentProgress(0);
        setActiveIndex((current) =>
          Math.min(current + 1, simulation.timeline.length - 1)
        );
        return;
      }
      animationFrame = window.requestAnimationFrame(renderFrame);
    };
    animationFrame = window.requestAnimationFrame(renderFrame);

    return () => window.cancelAnimationFrame(animationFrame);
  }, [
    activeIndex,
    isPlaying,
    mode,
    playbackSpeed,
    replayTiming.segmentDurationsMs,
    simulation.timeline.length,
  ]);

  const distance = input.segments.reduce(
    (total, segment) => total + segment.distanceKm,
    0
  );
  const isFinal = displayedIndex === simulation.timeline.length - 1;
  const isRoad = input.stageType === "road";
  const activeSegment = input.segments[displayedIndex];
  const finalSegment = input.segments.at(-1)!;
  const winnerResult = simulation.results.find(
    (result) => result.status === "finished" && result.rank === 1
  );
  const breakawayStillAhead = winnerResult
    ? simulation.timeline.at(-1)?.groups.some(
        (group) =>
          group.type === "breakaway" &&
          group.riderIds.includes(winnerResult.riderId)
      ) ?? false
    : false;
  const finalBattleScenario = getFinalBattleScenario(simulation);
  const isMassSprint = isMassGroupFinish(simulation);
  const finalVisualRiderIds = isMassSprint
    ? getLeadingFinishGroupRiderIds(simulation)
    : finalBattleScenario.contenderIds;
  const finalVisualRiderSet = new Set(finalVisualRiderIds);
  const maximumFinalVisualGapSeconds = Math.max(
    0,
    ...simulation.results
      .filter(
        (result) =>
          result.status === "finished" &&
          finalVisualRiderSet.has(result.riderId)
      )
      .map((result) => result.gapToWinnerSeconds)
  );
  const finishPassageDurationMs = getFinishPassageDurationMs(
    maximumFinalVisualGapSeconds
  );
  const finalSegmentMeters = Math.round(finalSegment.distanceKm * 1_000);
  const liveFinalProgress = Math.max(
    0,
    Math.min(
      1,
      liveState.progress * simulation.timeline.length -
        (simulation.timeline.length - 1)
    )
  );
  const displayedFinalMeters =
    mode === "live"
      ? Math.round(finalSegmentMeters * (1 - liveFinalProgress))
      : finalMetersRemaining;
  const liveFinishPassageProgress =
    mode === "live" && liveState.status === "finished" && liveState.endsAt
      ? Math.max(
          0,
          Math.min(
            1,
            (clock.getTime() - Date.parse(liveState.endsAt)) /
              finishPassageDurationMs
          )
        )
      : 0;
  const displayedFinishPassageProgress =
    mode === "live"
      ? liveFinishPassageProgress
      : finishPassageProgress;
  const liveSegmentProgress = Math.max(
    0,
    Math.min(
      1,
      liveState.progress * simulation.timeline.length - displayedIndex
    )
  );
  const displayedSegmentProgress =
    mode === "live" ? liveSegmentProgress : replaySegmentProgress;
  const timeTrialProgress = (displayedIndex + displayedSegmentProgress) /
    Math.max(1, timeTrialInput.segments.length);
  const timeTrialFrame = isRoad ? null : getTimeTrialVisualFrame(
    timeTrialSchedule,
    timeTrialProgress,
    simulation.timeline,
  );
  const courseDistanceKm = simulation.timeline.at(-1)?.completedDistanceKm ?? distance;
  const roadDistanceKm = isFinal
    ? courseDistanceKm - displayedFinalMeters / 1_000
    : visualSnapshot.completedDistanceKm;

  function getRiderDisplayDistance(riderId: string) {
    if (!timeTrialFrame) return roadDistanceKm;

    const active = timeTrialFrame.active.find((unit) => unit.riderIds.includes(riderId));
    if (active) return active.progress * courseDistanceKm;
    if (timeTrialFrame.finished.some((unit) => unit.riderIds.includes(riderId))) {
      return courseDistanceKm;
    }
    return undefined;
  }

  function getRiderEnergy(riderId: string) {
    const distance = getRiderDisplayDistance(riderId);
    return distance === undefined ? undefined : getRiderEnergyAtDistance(simulation, riderId, distance);
  }

  function getRiderTourWear(riderId: string) {
    if (!riderById.get(riderId)?.tourWear) return undefined;
    const distance = getRiderDisplayDistance(riderId);
    return distance === undefined ? undefined : getRiderTourWearAtDistance(simulation, riderId, distance);
  }
  const activePrimeResult =
    edition.raceFormat === "stage_race" && !isFinal
      ? simulation.primes.find(
          (prime) => prime.segmentNumber === activeSegment.segmentNumber
        ) ?? null
      : null;
  const previousPrimeResult =
    edition.raceFormat === "stage_race" && !isFinal
      ? simulation.primes.find(
          (prime) => prime.segmentNumber === activeSegment.segmentNumber - 1
        ) ?? null
      : null;

  useEffect(() => {
    if (mode !== "replay" || !isFinal || !isPlaying) return;

    const startedWithMeters = finalMetersRemainingRef.current;
    const startedWithPassageProgress = finishPassageProgressRef.current;
    const startedAt = window.performance.now();
    let animationFrame = 0;
    let lastRenderedAt = startedAt - RACE_RENDER_FRAME_INTERVAL_MS;
    const renderFrame = (now: number) => {
      if (now - lastRenderedAt < RACE_RENDER_FRAME_INTERVAL_MS) {
        animationFrame = window.requestAnimationFrame(renderFrame);
        return;
      }
      lastRenderedAt = now;
      const frame = getFinalReplayFrame({
        startedWithMeters,
        startedWithPassageProgress,
        finalSegmentMeters,
        elapsedMs: now - startedAt,
        playbackSpeed,
        approachDurationMs: replayTiming.finalApproachDurationMs,
        lastKilometerDurationMs: replayTiming.finalKilometerDurationMs,
        finishPassageDurationMs,
      });
      finalMetersRemainingRef.current = frame.metersRemaining;
      finishPassageProgressRef.current = frame.finishPassageProgress;
      setFinalMetersRemaining(frame.metersRemaining);
      setFinishPassageProgress(frame.finishPassageProgress);
      const segmentProgress = finalSegmentMeters > 0 ? 1 - frame.metersRemaining / finalSegmentMeters : 1;
      replaySegmentProgressRef.current = segmentProgress;
      setReplaySegmentProgress(segmentProgress);
      if (frame.complete) {
        setIsPlaying(false);
        return;
      }
      animationFrame = window.requestAnimationFrame(renderFrame);
    };
    animationFrame = window.requestAnimationFrame(renderFrame);

    return () => window.cancelAnimationFrame(animationFrame);
  }, [
    finalSegmentMeters,
    finishPassageDurationMs,
    isFinal,
    isPlaying,
    mode,
    playbackSpeed,
    replayTiming.finalApproachDurationMs,
    replayTiming.finalKilometerDurationMs,
  ]);

  function startReplay(fromBeginning: boolean) {
    if (fromBeginning) {
      setActiveIndex(0);
      setReplaySegmentProgress(0);
      setFinalMetersRemaining(finalSegmentMeters);
      setFinishPassageProgress(0);
    }
    setIsPlaying(true);

    if (mode !== "replay" || !onReplayStartAction || replayStartRequested.current) return;

    replayStartRequested.current = true;
    startTransition(async () => {
      try {
        replayStartRequested.current = await onReplayStartAction();
      } catch {
        replayStartRequested.current = false;
      }
    });
  }

  const raceContent = (
    <section
      data-tutorial-id="race-live-lab"
      className="overflow-hidden rounded-[2rem] border border-[#1D5145]/20 bg-[#071A17] text-[#FFFDF4] shadow-[0_30px_80px_rgba(7,26,23,0.22)]"
    >
      <div className="border-b border-white/10 bg-[radial-gradient(circle_at_top_right,rgba(66,185,154,0.2),transparent_38%)] px-5 py-6 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#72D4B7]">
              {mode === "live" ? "● Direct · diffusion synchronisée" : "Replay · résultat simulé"}
            </p>
            <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
              {input.name}
            </h2>
            <p className="mt-2 text-sm font-semibold text-[#AFC6BB]">
              {formatDistance(distance)} km · {input.segments.length} tronçons · {mode === "replay"
                ? <>{formatTime(replayTiming.totalDurationMs / 1_000)} à ×1</>
                : <>environ {getStageLiveState(stage, clock).durationMinutes} min de direct</>}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-[#C1D3CA]">
              Profil officiel du calendrier
            </span>
            <span className="rounded-full border border-[#F2C94C]/25 bg-[#F2C94C]/10 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-[#E9D98B]">
              Startlist officielle · {input.riders.length} engagés · {new Set(input.riders.map((rider) => rider.teamId)).size} équipe{new Set(input.riders.map((rider) => rider.teamId)).size > 1 ? "s" : ""}
            </span>
            <RaceWeatherBadge weather={raceWeather} />
            {mode === "replay" ? (
            <button
              type="button"
              onClick={() => {
                startReplay(true);
                setTab("live");
              }}
              className="min-h-11 rounded-xl bg-[#F2C94C] px-4 text-xs font-black uppercase tracking-wide text-[#17261E] transition hover:bg-[#F7DA73] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              ▶ Revoir depuis le départ
            </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="border-b border-white/10 px-3 py-4 sm:px-6">
        <details data-live-favorites className="group">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#102C28] px-5 py-4 text-white transition hover:bg-[#153630] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C] [&::-webkit-details-marker]:hidden">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#9BE0BC]">
                Pronostic d&apos;avant-course
              </p>
              <h3 className="mt-1 text-lg font-black">
                {stage.stageType === "team_time_trial"
                  ? "Équipes favorites de l’étape"
                  : "Favoris de l’étape"}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-[#DCECE5]">
                Startlist officielle
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F2C94C]/35 bg-[#F2C94C]/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-[#F2C94C]">
                <span className="group-open:hidden">Afficher la liste</span>
                <span className="hidden group-open:inline">Masquer la liste</span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="h-3.5 w-3.5 transition-transform group-open:rotate-180"
                  fill="none"
                >
                  <path
                    d="m5 7.5 5 5 5-5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </div>
          </summary>

          <RaceFavoritesPanel
            edition={edition}
            stage={stage}
            riders={favoriteRiders}
            frozen
            tone="dark"
            className="mt-3 [&>div:first-child]:hidden"
          />
        </details>
      </div>

      <nav
        data-tutorial-id="race-live-tabs"
        className="flex gap-1 overflow-x-auto border-b border-white/10 px-5 pt-3 sm:px-8"
        aria-label="Vues du moteur de course"
      >
        <TabButton active={tab === "live"} onClick={() => setTab("live")}>Live</TabButton>
        <TabButton active={tab === "classification"} onClick={() => setTab("classification")}>
          Classement
        </TabButton>
        <TabButton active={tab === "rules"} onClick={() => setTab("rules")}>
          Règles
        </TabButton>
      </nav>

      {tab !== "live" && mode === "replay" ? (
        <div className="px-5 pt-4 sm:px-8">
          <button
            type="button"
            data-tutorial-id="race-replay-controls"
            onClick={() => setTab("live")}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#72D4B7]/45 bg-[#72D4B7]/10 px-4 text-xs font-black text-[#9BE0CA] transition hover:bg-[#72D4B7]/20"
          >
            Revenir au Live
          </button>
        </div>
      ) : null}

      {tab === "live" ? (
        <div className="p-3 sm:p-6 xl:p-8">
          <RaceStageProfile
            segments={input.segments}
            activeSegmentNumber={activeSegment.segmentNumber}
            tone="dark"
            showLegend
            onSelectSegment={
              mode === "replay"
                ? (segmentNumber) => {
                    setActiveIndex(segmentNumber - 1);
                    setReplaySegmentProgress(0);
                    setFinalMetersRemaining(finalSegmentMeters);
                    setFinishPassageProgress(0);
                    setIsPlaying(false);
                  }
                : undefined
            }
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div
              data-tutorial-id="race-replay-controls"
              className="flex flex-wrap items-center gap-2"
            >
              {mode === "replay" ? <button
                type="button"
                onClick={() => {
                  if (isPlaying) setIsPlaying(false);
                  else startReplay(isFinal && finishPassageProgress >= 1);
                }}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#72D4B7]/45 bg-[#72D4B7]/10 px-4 text-xs font-black uppercase tracking-wide text-[#9BE0CA] transition hover:bg-[#72D4B7]/20"
              >
                <span aria-hidden="true">{isPlaying ? "Ⅱ" : "▶"}</span>
                {isPlaying
                  ? "Pause"
                  : isFinal && finishPassageProgress >= 1
                    ? "Revoir"
                    : "Lire la course"}
              </button> : (
                <span className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#EF5B65]/45 bg-[#EF5B65]/10 px-4 text-xs font-black uppercase tracking-wide text-[#FF9EA6]">
                  <span className="animate-pulse">●</span> En direct
                </span>
              )}
              {mode === "replay" ? (
                <PlaybackSpeedControl
                  value={playbackSpeed}
                  onChange={setPlaybackSpeed}
                />
              ) : null}
              <span className="text-xs font-bold text-[#AFC6BB]">
                Tronçon {snapshot.segmentNumber}/{input.segments.length} · {formatDistance(visualSnapshot.completedDistanceKm)} km
              </span>
              {mode === "replay" ? (
                <span aria-label="Temps de course" className="text-xs font-bold tabular-nums text-[#AFC6BB]">
                  {formatTime(((replayTiming.segmentStartTimesMs[activeIndex] ?? 0) +
                    (replayTiming.segmentDurationsMs[activeIndex] ?? 0) * replaySegmentProgress +
                    (isFinal ? finishPassageProgress * finishPassageDurationMs : 0)) / 1_000)}
                </span>
              ) : null}
            </div>
            <p className="text-[11px] font-semibold text-[#7E9B8F]">
              Touchez ou survolez un coureur pour voir sa forme.
            </p>
          </div>

          {timeTrialFrame ? (
            <RaceTimeTrialScene
              input={timeTrialInput}
              simulation={simulation}
              riderById={riderById}
              displayedIndex={displayedIndex}
              schedule={timeTrialSchedule}
              frame={timeTrialFrame}
              isMoving={mode === "live" || isPlaying}
              weather={raceWeather}
              favoriteNames={chalkFavoriteNames}
            />
          ) : isFinal && isMassSprint ? (
            <SprintLaneView
              simulation={simulation}
              riderById={riderById}
              segment={finalSegment}
              metersRemaining={displayedFinalMeters}
              finalSegmentMeters={finalSegmentMeters}
              scenario={finalBattleScenario}
              finishPassageProgress={displayedFinishPassageProgress}
              weather={raceWeather}
            />
          ) : isFinal ? (
            <FinishBattleView
              simulation={simulation}
              riderById={riderById}
              segment={finalSegment}
              breakawayStillAhead={breakawayStillAhead}
              metersRemaining={displayedFinalMeters}
              finalSegmentMeters={finalSegmentMeters}
              scenario={finalBattleScenario}
              finishPassageProgress={displayedFinishPassageProgress}
              weather={raceWeather}
            />
          ) : (
            <RoadScene
              snapshot={visualSnapshot}
              frontDynamics={displayedVisualFrame?.frontDynamics}
              riderById={riderById}
              segment={activeSegment}
              isMoving={mode === "live" || isPlaying}
              segmentProgress={displayedSegmentProgress}
              primeResult={activePrimeResult}
              previousPrimeResult={previousPrimeResult}
              visualSeed={simulation.seed}
              weather={raceWeather}
              favoriteNames={chalkFavoriteNames}
              teamNames={chalkTeamNames}
              countryCode={edition.countryCode}
            />
          )}

          <div className="mt-5 space-y-5">
            {!shouldHideRaceGaps(
              displayedIndex + 1,
              simulation.timeline.length
            ) ? (
              <RaceGapLine
                groups={visualSnapshot.groups}
                riderById={riderById}
                ownRiderIds={ownRiderIds}
              />
            ) : null}
            <RaceCommentary commentary={snapshot.commentary} />
          </div>
        </div>
      ) : tab === "classification" ? (
        mode === "live" ? (
          <LiveClassification
            snapshot={snapshot}
            riderById={riderById}
            officialResults={simulation.results}
            isRaceFinished={liveState.status === "finished"}
          />
        ) : (
          <Classification
            simulation={simulation}
            riderById={riderById}
            tourStandings={tourStandings}
          />
        )
      ) : (
        <ActiveRules />
      )}

      {mode === "replay" && standingsBeforeStage ? (
        <PreviousStageStandings
          stageNumber={stage.stageNumber}
          standings={standingsBeforeStage}
          riderById={riderById}
        />
      ) : null}
    </section>
  );

  return (
    <RaceRiderConditionProvider
      riderById={riderById}
      getRiderEnergy={getRiderEnergy}
      getRiderTourWear={getRiderTourWear}
    >
      {raceContent}
    </RaceRiderConditionProvider>
  );
}

export function PlaybackSpeedControl({
  value,
  onChange,
}: {
  value: RaceReplaySpeed;
  onChange: (speed: RaceReplaySpeed) => void;
}) {
  return (
    <select
      value={value}
      onChange={(event) => {
        const speed = Number(event.target.value);
        if (isRaceReplaySpeed(speed)) onChange(speed);
      }}
      className="min-h-10 max-w-full rounded-xl border border-white/15 bg-[#102C28] px-3 py-2 text-xs font-black text-[#FFFDF4]"
      aria-label="Vitesse du replay"
      title="À ×1, le replay suit le temps de course."
    >
      {RACE_REPLAY_SPEEDS.map((speed) => (
        <option key={speed} value={speed}>{speed === 1 ? "×1 · Temps réel" : `×${speed}`}</option>
      ))}
    </select>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`border-b-2 px-4 py-3 text-xs font-black uppercase tracking-widest transition ${
        active
          ? "border-[#F2C94C] text-[#F2C94C]"
          : "border-transparent text-[#8FA99D] hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function RaceVisualViewport({
  children,
  className,
  style,
  motionIntensity,
}: {
  children: React.ReactNode;
  className: string;
  style?: CSSProperties;
  motionIntensity?: "calm" | "controlled" | "urgent";
}) {
  return (
    <div className="mt-6">
      <p className="mb-2 text-right text-[10px] font-bold text-[#8FA99D] lg:hidden">
        Glissez horizontalement pour suivre la course
      </p>
      <div
        dir="rtl"
        role="region"
        aria-label="Visualisation de la course, défilement horizontal sur téléphone"
        className="-mx-3 overflow-x-auto px-3 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:overflow-visible lg:px-0"
      >
        <div
          dir="ltr"
          data-race-motion-intensity={motionIntensity}
          className={`cm-race-visual-viewport relative min-w-[58rem] overflow-hidden lg:min-w-0 ${className}`}
          style={style}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function RoadScene({
  snapshot,
  frontDynamics,
  riderById,
  segment,
  isMoving,
  segmentProgress,
  primeResult,
  previousPrimeResult,
  visualSeed,
  weather,
  favoriteNames,
  teamNames,
  countryCode,
}: {
  snapshot: StageSimulationResult["timeline"][number];
  frontDynamics?: RaceVisualFrame["frontDynamics"];
  riderById: Map<string, RiderSimulationInput>;
  segment: RaceCalendarStage["segments"][number];
  isMoving: boolean;
  segmentProgress: number;
  primeResult: RacePrimeResult | null;
  previousPrimeResult: RacePrimeResult | null;
  visualSeed: string | number;
  weather: RaceWeather;
  favoriteNames: readonly string[];
  teamNames: readonly string[];
  countryCode: string;
}) {
  const motionProfile = getRaceVisualMotionProfile(frontDynamics);
  const roadMarkingMotion = getRaceRoadMarkingMotion({
    cycleDistance: 14,
    viewportDistance: 100,
    sceneryDurationSeconds: motionProfile.sceneryDurationSeconds,
  });
  const groups = snapshot.groups.slice(0, 6);
  const mediaGroupPositions = groups.map((group) =>
    getGroupScreenPosition(group, groups),
  );
  const primeWinnerId =
    segmentProgress >= 0.5
      ? primeResult?.classification[0]?.riderId ?? null
      : null;
  const primeSprintProgress = getIntermediateSprintVisualProgress({
    primeType: primeResult?.prime.type ?? null,
    segmentProgress,
  });
  const primeSprintContenderIds =
    primeSprintProgress === null
      ? []
      : primeResult?.classification
          .slice(0, 3)
          .map((classified) => classified.riderId) ?? [];
  const roadSlopeOffset = getRaceRoadSlopeOffset(
    segment.averageGradientPct,
  );
  const roadDepthPct = 32;
  const roadTopCenterPct = Math.min(
    54,
    99 - roadDepthPct - Math.abs(roadSlopeOffset),
  );
  const roadLeftPct = roadTopCenterPct + roadSlopeOffset;
  const roadRightPct = roadTopCenterPct - roadSlopeOffset;
  const roadBottomLeftPct = roadLeftPct + roadDepthPct;
  const roadBottomRightPct = roadRightPct + roadDepthPct;
  const roadSlopePerHorizontalPct = (roadRightPct - roadLeftPct) / 100;
  const roadMarkingPathScale = Math.hypot(1, roadSlopePerHorizontalPct);
  const roadYAtHorizontalPct = (x: number, depth = 0) =>
    roadLeftPct + roadSlopePerHorizontalPct * x + depth;
  const scenery = getRaceSceneryKind({
    seed: visualSeed,
    segment,
    isStart: segment.segmentNumber === 1,
  });
  const showSpectators = shouldShowRaceSpectators({
    seed: visualSeed,
    segmentNumber: segment.segmentNumber,
    scenery,
    terrain: segment.terrain,
  });
  const spectatorTeamPalettes = useMemo(
    () => getRaceSpectatorTeamPalettes(riderById),
    [riderById],
  );
  const sprinterGroup = groups.find((group) =>
    group.riderIds.some((riderId) => {
      const rider = riderById.get(riderId);
      return Boolean(
        rider &&
          (isRaceSprinterRole(rider.role) ||
            (rider.ratings.sprint >= 82 &&
              rider.ratings.sprint >= rider.ratings.mountain + 14)),
      );
    }),
  );
  const sprinterRider = sprinterGroup
    ? sprinterGroup.riderIds
        .map((riderId) => riderById.get(riderId))
        .find(
          (rider) =>
            rider &&
            (isRaceSprinterRole(rider.role) ||
              (rider.ratings.sprint >= 82 &&
                rider.ratings.sprint >= rider.ratings.mountain + 14)),
        ) ?? null
    : null;
  const rareSupporterRun = getRareClimbSprinterSupporterRun({
    visualSeed,
    segmentNumber: segment.segmentNumber,
    terrain: segment.terrain,
    averageGradientPct: segment.averageGradientPct,
    segmentProgress,
    hasSprinter: Boolean(sprinterRider),
  });
  const featuredRunner =
    rareSupporterRun && sprinterGroup && sprinterRider
      ? {
          x: getGroupScreenPosition(sprinterGroup, groups) * 10,
          side: rareSupporterRun.side,
          phase: rareSupporterRun.phase,
          primaryColor: sprinterRider.teamPrimaryColor,
          secondaryColor: sprinterRider.teamSecondaryColor,
          teamId: sprinterRider.teamId,
        }
      : null;
  const roadPatternId = `road-surface-${segment.segmentNumber}`;
  const departureProgress =
    snapshot.segmentNumber === 1 && segmentProgress < 0.46
      ? Math.max(0, Math.min(1, segmentProgress / 0.46))
      : null;
  const departureGroup =
    snapshot.groups.find((group) => group.type === "peloton") ??
    snapshot.groups[0] ??
    null;
  const sky =
    segment.terrain === "climb"
      ? "bg-[linear-gradient(#83C0D0_0_40%,#7FAE72_40%_100%)]"
      : segment.terrain === "descent"
        ? "bg-[linear-gradient(#9ACFDA_0_47%,#A7C585_47%_100%)]"
        : "bg-[linear-gradient(#8FD1DC_0_46%,#A7C585_46%_100%)]";
  const trailingGroup = groups.at(-1) ?? null;
  const trailingGroupLeft = trailingGroup
    ? getGroupScreenPosition(trailingGroup, groups)
    : 18;
  const convoyLeft = Math.max(6, trailingGroupLeft - 12);
  const convoyTop =
    roadLeftPct +
    (roadRightPct - roadLeftPct) * (convoyLeft / 100) +
    roadDepthPct * 0.58;
  const convoyRider = trailingGroup
    ? riderById.get(trailingGroup.riderIds[0] ?? "") ?? null
    : null;

  return (
    <RaceVisualViewport
      className={`h-72 rounded-3xl border border-white/10 shadow-inner shadow-black/25 ${sky}`}
      motionIntensity={motionProfile.intensity}
      style={
        {
          "--cm-scene-flow-duration": `${motionProfile.sceneryDurationSeconds}s`,
        } as CSSProperties
      }
    >
      <div aria-hidden="true" className="absolute left-8 top-7 h-16 w-16 rounded-full bg-[#FFF2B5] opacity-80 blur-sm" />
      <RaceSceneryBackdrop kind={scenery} isMoving={isMoving} showSpectators={false} />
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        <RoadSurfaceDefinition
          id={roadPatternId}
          surface={segment.surface}
          compact
          isMoving={isMoving}
        />
        <path
          d={`M 0 ${roadBottomLeftPct} L 100 ${roadBottomRightPct} L 100 100 L 0 100 Z`}
          fill="#5F8658"
          data-road-foreground="sloped"
        />
        <path
          d={`M -2 ${roadYAtHorizontalPct(-2)} L 102 ${roadYAtHorizontalPct(102)}`}
          fill="none"
          stroke="#557450"
          strokeWidth="8"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={`M -2 ${roadYAtHorizontalPct(-2)} L 102 ${roadYAtHorizontalPct(102)}`}
          fill="none"
          stroke="#C8B889"
          strokeWidth="5.2"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={`M 0 ${roadLeftPct} L 100 ${roadRightPct} L 100 ${roadBottomRightPct} L 0 ${roadBottomLeftPct} Z`}
          fill={segment.surface === "cobbles" ? `url(#${roadPatternId})` : `url(#${roadPatternId}-asphalt)`}
          data-road-bounds="parallel"
          data-road-slope-offset={roadSlopeOffset}
        />
        {shouldShowRaceRoadMarkings(segment.surface) ? (
          <path
            d={`M -18 ${roadYAtHorizontalPct(-18, roadDepthPct * 0.52)} L 118 ${roadYAtHorizontalPct(118, roadDepthPct * 0.52)}`}
            fill="none"
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="0.85"
            strokeDasharray={`${8 * roadMarkingPathScale} ${6 * roadMarkingPathScale}`}
            data-road-flow-direction="right-to-left"
            data-road-marking-motion="world-synchronized"
            data-road-marking-horizontal-cycle={roadMarkingMotion.cycleDistance}
            className={isMoving ? "cm-race-road-marking-svg" : ""}
            style={
              {
                "--cm-race-road-marking-cycle-distance":
                  roadMarkingMotion.cycleDistance * roadMarkingPathScale,
                "--cm-race-road-marking-cycle-duration":
                  `${roadMarkingMotion.durationSeconds}s`,
              } as CSSProperties
            }
          />
        ) : null}
        <RaceRoadChalk
          show={segment.terrain === "climb"}
          favoriteNames={favoriteNames}
          teamNames={teamNames}
          countryCode={countryCode}
          visualSeed={`${visualSeed}:${segment.segmentNumber}`}
          roadLeft={roadLeftPct}
          roadRight={roadRightPct}
          roadDepth={roadDepthPct}
          isMoving={isMoving}
        />
        {[0, roadDepthPct].map((depth) => (
          <path
            key={depth}
            d={`M 0 ${roadLeftPct + depth} L 100 ${roadRightPct + depth}`}
            fill="none"
            stroke="rgba(16,32,27,0.58)"
            strokeWidth="1.25"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <RaceBiotopeForeground
        kind={scenery}
        roadLeftY={roadBottomLeftPct * 3.2}
        roadRightY={roadBottomRightPct * 3.2}
        isMoving={isMoving}
      />
      <RaceRoadsideCrowd
        show={showSpectators || Boolean(featuredRunner)}
        isMoving={isMoving}
        roadLeftY={roadLeftPct * 3.2}
        roadRightY={roadRightPct * 3.2}
        roadDepthY={roadDepthPct * 3.2}
        terrain={segment.terrain}
        teamPalettes={spectatorTeamPalettes}
        featuredRunner={featuredRunner}
      />
      <RaceMediaConvoy
        isMoving={isMoving}
        visualSeed={`${visualSeed}:${segment.segmentNumber}:media`}
        groupPositions={mediaGroupPositions}
        roadGeometry={{
          leftPct: roadLeftPct,
          rightPct: roadRightPct,
          depthPct: roadDepthPct,
        }}
        showHelicopter={
          getVisualSeedNumber(
            `${visualSeed}:${segment.segmentNumber}:helicopter`,
          ) % 4 === 0
        }
      />
      <RaceWeatherOverlay weather={weather} />
      <p className="absolute right-4 top-4 rounded-full bg-[#071A17]/70 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur">
        {terrainLabel(segment.terrain)} {segment.averageGradientPct ? `${segment.averageGradientPct > 0 ? "+" : ""}${segment.averageGradientPct} %` : ""} · {segment.surface === "cobbles" ? "secteur pavé · " : ""}{formatDistance(snapshot.completedDistanceKm)} km
      </p>

      {departureProgress !== null && departureGroup ? (
        <RaceDepartureSequence
          riderIds={departureGroup.riderIds}
          riderById={riderById}
          roadLeftPct={roadLeftPct}
          roadRightPct={roadRightPct}
          roadDepthPct={roadDepthPct}
          progress={departureProgress}
          isMoving={isMoving}
        />
      ) : (
        <>
          <PrimePassageOverlay
            primeResult={primeResult}
            previousPrimeResult={previousPrimeResult}
            segmentProgress={segmentProgress}
            riderById={riderById}
            roadLeftPct={roadLeftPct}
            roadRightPct={roadRightPct}
          />

          <RaceIncidentOverlay
            incidents={snapshot.incidents}
            riderById={riderById}
          />

          {groups.map((group, groupIndex) => {
        const left = getGroupScreenPosition(group, groups);
        const roadFormationTopPct = getRaceRoadFormationTop({
          roadLeft: roadLeftPct,
          roadRight: roadRightPct,
          roadDepth: roadDepthPct,
          horizontalPosition: left,
        });
        const visibleRiderIds = getVisibleRiderIds({
          group,
          incidents: snapshot.incidents,
          riderById,
          priorityRiderIds: [
            ...(group.type === "breakaway"
              ? (frontDynamics?.activeRelayRiderIds ?? [])
              : []),
            ...(primeSprintContenderIds.length > 0
              ? primeSprintContenderIds
              : primeWinnerId
                ? [primeWinnerId]
                : []),
          ],
          maximumVisibleRiders: groups.length <= 3 ? 7 : 5,
        });
        const displayLabel = getRaceGroupDisplayLabel({
          type: group.type,
          riderCount: group.riderIds.length,
          gapToLeaderSeconds: group.gapToLeaderSeconds,
          fallbackLabel: group.label,
        });
        return (
          <div
            key={group.id}
            className="cm-race-motion-layer pointer-events-none absolute inset-0 transition-transform duration-150 ease-linear"
            style={{
              transform: `translate3d(${left}%, ${roadFormationTopPct}%, 0)`,
              zIndex: 20 - groupIndex,
            }}
            title={group.riderIds.map((id) => riderById.get(id)?.name).filter(Boolean).join(", ")}
          >
            <div className="pointer-events-auto absolute left-0 top-0 -translate-x-1/2">
            <div className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#071A17]/85 px-2.5 py-1 text-center text-[10px] font-black text-white shadow-lg backdrop-blur">
              {displayLabel} {group.gapToLeaderSeconds > 0 ? `+${formatGap(group.gapToLeaderSeconds)}` : ""}
            </div>
            <RaceGroupFormation
              group={group}
              riderIds={visibleRiderIds}
              riderById={riderById}
              incidents={snapshot.incidents}
              primeWinnerId={primeWinnerId}
              primeResult={primeResult}
              isMoving={isMoving}
              compact={groups.length >= 4}
              primeSprintContenderIds={primeSprintContenderIds}
              primeSprintProgress={primeSprintProgress}
              frontDynamics={frontDynamics}
              terrain={segment.terrain}
            />
            </div>
          </div>
        );
          })}
          {
            trailingGroup &&
            convoyRider &&
            shouldShowRaceSupportCars(groups.length) ? (
              <RaceSupportConvoy
                left={convoyLeft}
                top={convoyTop}
                primaryColor={
                  convoyRider.teamJersey?.primaryColor ??
                  convoyRider.teamPrimaryColor
                }
                secondaryColor={
                  convoyRider.teamJersey?.secondaryColor ??
                  convoyRider.teamSecondaryColor
                }
                isMoving={isMoving}
                showSecondCar={groups.length <= 2}
              />
            ) : null
          }
        </>
      )}
    </RaceVisualViewport>
  );
}

export function RoadSurfaceDefinition({
  id,
  surface,
  compact = false,
  isMoving = false,
}: {
  id: string;
  surface: RaceCalendarStage["segments"][number]["surface"];
  compact?: boolean;
  isMoving?: boolean;
}) {
  const width = compact ? 3.6 : 18;
  const height = compact ? 2.4 : 11;
  const strokeWidth = compact ? 0.14 : 0.72;

  return (
    <defs>
      <pattern
        id={`${id}-asphalt`}
        width={compact ? 4.2 : 19}
        height={compact ? 3.2 : 14}
        patternUnits="userSpaceOnUse"
        data-road-asphalt-texture="layered-mineral"
      >
        <rect
          width={compact ? 4.2 : 19}
          height={compact ? 3.2 : 14}
          fill="#35453F"
        />
        <circle
          cx={compact ? 0.8 : 4}
          cy={compact ? 0.7 : 3}
          r={compact ? 0.09 : 0.42}
          fill="#D9E0DC"
          opacity="0.17"
        />
        <circle
          cx={compact ? 3.1 : 14}
          cy={compact ? 2.2 : 10}
          r={compact ? 0.07 : 0.3}
          fill="#111B17"
          opacity="0.2"
        />
        <circle
          cx={compact ? 2.1 : 9.5}
          cy={compact ? 1.1 : 5.5}
          r={compact ? 0.05 : 0.24}
          fill="#A9B4AE"
          opacity="0.21"
        />
        <path
          d={
            compact
              ? "M.2 2.8 1.1 2.5l.7.3 1.2-.5"
              : "M1 12.3 5 10.8l3.2 1.1 5.4-2.2"
          }
          fill="none"
          stroke="#111A17"
          strokeWidth={compact ? 0.05 : 0.24}
          opacity="0.32"
        />
        <path
          d={compact ? "M0 .35h4.2" : "M0 1.8h19"}
          stroke="#63716B"
          strokeWidth={compact ? 0.04 : 0.18}
          opacity="0.2"
        />
      </pattern>
      {surface === "cobbles" ? (
        <>
          <linearGradient id={`${id}-cobble-base`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7B756A" />
            <stop offset="0.46" stopColor="#68635A" />
            <stop offset="1" stopColor="#4E4B45" />
          </linearGradient>
          <pattern
            id={id}
            width={width}
            height={height}
            patternUnits="userSpaceOnUse"
            data-road-cobble-texture="volumetric-grid"
            data-road-cobble-flow={isMoving ? "right-to-left" : "paused"}
          >
            {isMoving ? (
              <animate
                attributeName="x"
                from="0"
                to={compact ? -28.8 : -36}
                dur="0.62s"
                repeatCount="indefinite"
              />
            ) : null}
            <rect width={width} height={height} fill={`url(#${id}-cobble-base)`} />
            <path
              d={`M0 ${height / 2}H${width}M${width / 2} 0v${height / 2}M${width * 0.24} ${height / 2}V${height}M${width * 0.74} ${height / 2}V${height}`}
              fill="none"
              stroke="#34322E"
              strokeWidth={strokeWidth * 1.2}
              opacity="0.9"
            />
            <path
              d={`M0 ${height / 2 - strokeWidth}H${width}M${width / 2 - strokeWidth} 0v${height / 2}M${width * 0.24 - strokeWidth} ${height / 2}V${height}M${width * 0.74 - strokeWidth} ${height / 2}V${height}`}
              fill="none"
              stroke="#AAA08F"
              strokeWidth={strokeWidth * 0.58}
              opacity="0.78"
            />
            <path d={`M0 0H${width}M0 ${height}H${width}`} stroke="#393732" strokeWidth={strokeWidth} opacity="0.86" />
            <path d={`M${width * 0.08} ${height * 0.2}h${width * 0.15}M${width * 0.58} ${height * 0.72}h${width * 0.11}`} stroke="#C2B9A8" strokeWidth={strokeWidth * 0.34} strokeLinecap="round" opacity="0.44" />
          </pattern>
        </>
      ) : null}
    </defs>
  );
}

export function RoadTextureOverlay({
  surface,
  isMoving,
}: {
  surface: RaceCalendarStage["segments"][number]["surface"];
  isMoving: boolean;
}) {
  const backgroundImage =
    surface === "cobbles"
      ? "linear-gradient(90deg,rgba(44,41,36,.78) 1px,transparent 1px),linear-gradient(0deg,rgba(48,45,40,.72) 1px,transparent 1px),linear-gradient(90deg,transparent 1px,rgba(198,187,167,.34) 2px,transparent 3px),linear-gradient(0deg,transparent 1px,rgba(190,181,163,.3) 2px,transparent 3px),linear-gradient(145deg,#777168,#514E48)"
      : "radial-gradient(circle at 20% 30%,rgba(255,255,255,.08) 0 1px,transparent 1.5px),linear-gradient(90deg,transparent,rgba(255,255,255,.025),transparent)";

  return (
    <div
      aria-hidden="true"
      data-road-surface={surface}
      data-road-flow-direction={
        surface === "cobbles" ? "right-to-left" : undefined
      }
      className={`pointer-events-none absolute inset-0 opacity-75 ${
        surface === "cobbles" && isMoving
          ? "cm-race-cobble-flow-strip"
          : ""
      }`}
      style={{
        backgroundImage,
        backgroundSize:
          surface === "cobbles"
            ? "18px 11px, 18px 11px, 18px 11px, 18px 11px, 100% 100%"
            : "34px 34px, 100% 100%",
      }}
    />
  );
}

function RaceDepartureSequence({
  riderIds,
  riderById,
  roadLeftPct,
  roadRightPct,
  roadDepthPct,
  progress,
  isMoving,
}: {
  riderIds: string[];
  riderById: Map<string, RiderSimulationInput>;
  roadLeftPct: number;
  roadRightPct: number;
  roadDepthPct: number;
  progress: number;
  isMoving: boolean;
}) {
  const startLinePosition = 40;
  const pelotonPosition = 12 + progress * 72;
  const carPosition = 34 + progress * 70;
  const pelotonRoadTop = getRaceRoadFormationTop({
    roadLeft: roadLeftPct,
    roadRight: roadRightPct,
    roadDepth: roadDepthPct,
    horizontalPosition: pelotonPosition,
  });
  const carRoadTop =
    roadLeftPct +
    (roadRightPct - roadLeftPct) *
      (Math.min(100, carPosition) / 100) +
    roadDepthPct * 0.62;
  const startLineRoadTop =
    roadLeftPct +
    (roadRightPct - roadLeftPct) * (startLinePosition / 100);
  const hasCrossedStartLine = pelotonPosition >= startLinePosition;

  return (
    <>
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      >
        <line
          x1={startLinePosition}
          y1={startLineRoadTop}
          x2={startLinePosition}
          y2={startLineRoadTop + roadDepthPct}
          stroke="#FFFDF4"
          strokeWidth="1.4"
          strokeDasharray="2.4 1.7"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div
        className="absolute z-30 -translate-x-1/2 -translate-y-full rounded-t-lg bg-[#FFFDF4] px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.17em] text-[#17261E] shadow-lg"
        style={{
          left: `${startLinePosition}%`,
          top: `${Math.max(23, startLineRoadTop - 2)}%`,
        }}
      >
        Départ
      </div>

      <div className="absolute left-4 top-4 z-30 max-w-[62%] rounded-xl bg-[#071A17]/88 px-3 py-2 text-white shadow-xl backdrop-blur">
        <p className="text-[10px] font-black uppercase tracking-widest text-[#F2C94C]">
          {hasCrossedStartLine
            ? "La course est lancée"
            : "Départ fictif · drapeau du directeur de course"}
        </p>
        <p className="mt-1 text-[9px] font-bold text-[#C1D3CA]">
          Le peloton franchit ensemble la ligne de départ.
        </p>
      </div>

      <div
        className="cm-race-motion-layer pointer-events-none absolute inset-0 z-20 transition-transform duration-150 ease-linear"
        style={{
          transform: `translate3d(${carPosition}%, ${carRoadTop + 3}%, 0)`,
        }}
      >
        <div className="absolute left-0 top-0 -translate-x-1/2 -translate-y-full">
          <RaceDirectorCar isMoving={isMoving} />
        </div>
      </div>

      <div
        className="cm-race-motion-layer pointer-events-none absolute inset-0 z-20 transition-transform duration-150 ease-linear"
        style={{
          transform: `translate3d(${pelotonPosition}%, ${pelotonRoadTop}%, 0)`,
        }}
        title={riderIds
          .map((riderId) => riderById.get(riderId)?.name)
          .filter(Boolean)
          .join(", ")}
      >
        <div className="pointer-events-auto absolute left-0 top-0 -translate-x-1/2">
        <div className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#071A17]/88 px-3 py-1 text-center text-[9px] font-black text-white shadow-lg backdrop-blur">
          Peloton · {riderIds.length} coureurs
        </div>
        <RaceDepartureFormation
          riderIds={riderIds}
          riderById={riderById}
          isMoving={isMoving}
        />
        </div>
      </div>
    </>
  );
}

export function RaceDirectorCar({ isMoving }: { isMoving: boolean }) {
  return (
    <svg
      viewBox="0 0 154 82"
      role="img"
      aria-label="Voiture du directeur de course agitant le drapeau de départ"
      data-race-director-car="detailed"
      data-race-car-direction="right"
      data-race-car-front="right"
      className={`h-18 w-36 overflow-visible drop-shadow-xl ${
        isMoving ? "cm-support-car" : ""
      }`}
    >
      <defs>
        <linearGradient id="director-car-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F05A62" />
          <stop offset="0.35" stopColor="#C92F3C" />
          <stop offset="1" stopColor="#8F1F2A" />
        </linearGradient>
        <linearGradient id="director-car-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F4FAF8" />
          <stop offset="1" stopColor="#66827D" />
        </linearGradient>
        <pattern id="director-car-paint" width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="0.7" cy="0.8" r="0.18" fill="#FFFFFF" opacity="0.36" />
          <circle cx="2.2" cy="2.1" r="0.15" fill="#431016" opacity="0.3" />
        </pattern>
      </defs>
      <ellipse cx="76" cy="70" rx="66" ry="4.5" fill="rgba(5,17,14,0.22)" />
      <path
        d="M8 58 15 43q2-5 8-6l28-5 12-13q3-4 9-4h31q6 0 10 5l17 18 13 4q6 2 7 8l1 9-7 5h-14a14 14 0 0 0-27 0H52a14 14 0 0 0-27 0H12q-5-1-4-6Z"
        fill="url(#director-car-body)"
        stroke="#F7E9E7"
        strokeWidth="1.05"
        strokeLinejoin="round"
      />
      <path
        d="m56 32 11-13q2-2 6-2h11v16Zm31-15h14q4 0 7 4l13 13H87Z"
        fill="url(#director-car-glass)"
        stroke="#E3ECE8"
        strokeWidth="0.85"
      />
      <path d="M86 17v17M112 24l9 10" stroke="#435E59" strokeWidth="0.72" />
      <path d="M59 30q24-10 59 2" fill="none" stroke="#FFFFFF" strokeWidth="1.1" opacity="0.27" />
      <path d="M18 43h119v17H18Z" fill="url(#director-car-paint)" opacity="0.18" data-race-car-texture="metallic-paint" />
      <path d="M18 43h119" stroke="#FFFDF4" strokeWidth="1.2" opacity="0.8" />
      <path d="M56 33 51 60m36-26v26m39-26 5 20" fill="none" stroke="#57141B" strokeWidth="0.65" opacity="0.7" />
      <path d="M68 40h8m23 0h8" stroke="#5C1720" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M120 31h8l6 4h-12" fill="#B52632" stroke="#E3ECE8" strokeWidth="0.7" />
      <path d="M12 45h9v5h-8" fill="#7A101B" stroke="#F9B7BC" strokeWidth="0.5" />
      <rect x="136" y="44" width="10" height="5" rx="2.2" fill="#FFF2B5" stroke="#FFFDF4" strokeWidth="0.5" />
      <path d="M146 52h5v7h-8" fill="none" stroke="#F7E9E7" strokeWidth="0.8" strokeLinecap="round" />
      <path d="M149 43h12" stroke="#FFF2B5" strokeWidth="1.1" strokeLinecap="round" opacity="0.42" />
      <path d="M149 44.5h5m-5 3h6" stroke="#FFF2B5" strokeWidth="0.7" strokeLinecap="round" opacity="0.8" />
      <path d="M12 56h9m115 0h13M65 59h27" stroke="#411015" strokeWidth="1" strokeLinecap="round" />
      <path d="M68 22q8 5 15 10m8-13q11 7 19 14" stroke="#EAF5F1" strokeWidth="0.55" opacity="0.55" data-race-car-detail="windshield-reflection" />
      <path d="M71 32 63 28m42 5 9-4" stroke="#263C36" strokeWidth="0.72" data-race-car-detail="windshield-wipers" />
      <path d="M52 34 43 37l2 4 9-2m71-4 10 2-2 4-8-2" fill="#B52632" stroke="#F2E9E5" strokeWidth="0.62" data-race-car-detail="side-mirrors" />
      <path d="M137 52h12v5h-14" fill="#67766F" stroke="#F4E9E6" strokeWidth="0.5" data-race-car-detail="front-grille" />
      <rect x="120" y="58" width="18" height="4.5" rx="1" fill="#F5F6EF" stroke="#411015" strokeWidth="0.5" data-race-car-detail="license-plate" />
      <text x="129" y="61.2" textAnchor="middle" fontSize="2.8" fontWeight="800" fill="#214C72">DIRECTION</text>

      {[38, 116].map((wheelX) => (
        <g
          key={wheelX}
          data-race-car-wheel="fine"
          data-race-car-wheel-animation={isMoving ? "running" : "paused"}
        >
          <circle cx={wheelX} cy="63" r="10.5" fill="#101714" stroke="#26352F" strokeWidth="1.1" />
          <path d={`M${wheelX - 8} 56.2q8-5 16 0M${wheelX - 9.5} 63q9.5 3 19 0`} fill="none" stroke="#53615C" strokeWidth="0.42" strokeDasharray="1.2 1" opacity="0.7" data-race-car-detail="tire-tread" />
          <circle cx={wheelX} cy="63" r="6.3" fill="#8B9A93" stroke="#E2EBE6" strokeWidth="0.72" />
          <circle cx={wheelX} cy="63" r="4.7" fill="#465851" stroke="#C5D1CB" strokeWidth="0.42" data-race-car-detail="brake-disc" />
          <g
            data-race-car-wheel-rotor="centered"
            className={isMoving ? "cm-race-car-wheel" : ""}
          >
            <path
              d={`M${wheelX - 5} 63h10M${wheelX} 58v10`}
              stroke="#D8E2DD"
              strokeWidth="0.52"
            />
            <path
              d={`M${wheelX - 3.55} 59.45l7.1 7.1M${wheelX + 3.55} 59.45l-7.1 7.1`}
              stroke="#D8E2DD"
              strokeWidth="0.52"
            />
          </g>
          <circle cx={wheelX} cy="63" r="2" fill="#24342E" />
        </g>
      ))}

      <g transform="translate(94 16)">
        <circle cx="0" cy="-7" r="4" fill="#D8A17C" stroke="#9D6D50" strokeWidth="0.55" />
        <path d="M-3-3 4 7" stroke="#D8A17C" strokeWidth="3" strokeLinecap="round" />
        <path d="M3 4 14 12" stroke="#D8A17C" strokeWidth="2.4" strokeLinecap="round" />
        <g transform="translate(14 12)">
          <g className={isMoving ? "cm-start-flag" : ""}>
            <path d="M0 0V-31" stroke="#FFFDF4" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M1-31h28l-7 9H1Z" fill="#F2C94C" stroke="#17261E" strokeWidth="0.9" strokeLinejoin="round" />
          </g>
        </g>
      </g>
      <text x="78" y="52" textAnchor="middle" fill="#FFFDF4" fontSize="6" fontWeight="900" letterSpacing="1">
        COURSE
      </text>
    </svg>
  );
}

function PrimePassageOverlay({
  primeResult,
  previousPrimeResult,
  segmentProgress,
  riderById,
  roadLeftPct,
  roadRightPct,
}: {
  primeResult: RacePrimeResult | null;
  previousPrimeResult: RacePrimeResult | null;
  segmentProgress: number;
  riderById: Map<string, RiderSimulationInput>;
  roadLeftPct: number;
  roadRightPct: number;
}) {
  const normalizedProgress = Math.max(0, Math.min(1, segmentProgress));
  const classificationPrime =
    primeResult && normalizedProgress >= 0.64
      ? primeResult
      : previousPrimeResult && normalizedProgress <= 0.46
        ? previousPrimeResult
        : null;
  const isMountain = primeResult?.prime.type === "mountain";
  const gateLeftPct = 108 - normalizedProgress * 38;
  const gateRoadTopPct =
    roadLeftPct +
    (roadRightPct - roadLeftPct) *
      (Math.max(0, Math.min(100, gateLeftPct)) / 100);

  return (
    <>
      {primeResult ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 z-[15] w-3 -translate-x-1/2 transition-[left,top] duration-100 ease-linear"
          style={{
            left: `${gateLeftPct}%`,
            top: `${Math.max(30, gateRoadTopPct - 3)}%`,
          }}
        >
          <div
            className={`absolute left-1/2 top-0 min-w-max -translate-x-1/2 -translate-y-full rounded-t-lg border-2 px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.16em] text-white shadow-xl ${
              isMountain
                ? "border-[#FF9EA6] bg-[#A92E3B]"
                : "border-[#9BE0CA] bg-[#176951]"
            }`}
          >
            {formatPrimeLabel(primeResult)}
          </div>
          <div
            className={`h-full min-h-28 w-3 border-x border-white/70 shadow-[0_0_18px_rgba(255,255,255,0.35)] ${
              isMountain
                ? "bg-[repeating-linear-gradient(0deg,#FFFDF4_0_7px,#EF5B65_7px_14px)]"
                : "bg-[repeating-linear-gradient(0deg,#FFFDF4_0_7px,#43C892_7px_14px)]"
            }`}
          />
          <div
            className={`absolute -left-8 bottom-0 h-2 w-16 -skew-y-6 border-y border-white/65 ${
              isMountain
                ? "bg-[repeating-linear-gradient(90deg,#FFFDF4_0_8px,#EF5B65_8px_16px)]"
                : "bg-[repeating-linear-gradient(90deg,#FFFDF4_0_8px,#43C892_8px_16px)]"
            }`}
          />
        </div>
      ) : null}

      {classificationPrime ? (
        <PrimeClassificationPopup
          key={`${classificationPrime.segmentNumber}-${classificationPrime.prime.type}`}
          primeResult={classificationPrime}
          riderById={riderById}
        />
      ) : null}
    </>
  );
}

export function PrimeClassificationPopup({
  primeResult,
  riderById,
}: {
  primeResult: RacePrimeResult;
  riderById: ReadonlyMap<
    string,
    Pick<RiderSimulationInput, "name" | "teamName">
  >;
}) {
  const isMountain = primeResult.prime.type === "mountain";
  const [expandedOnMobile, setExpandedOnMobile] = useState(false);

  return (
    <aside
      role="status"
      aria-live="polite"
      data-mobile-prime-classification="compact"
      className={`absolute bottom-2 right-2 z-[60] max-h-[calc(100%-1rem)] w-[min(17rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border bg-[#071A17]/95 p-2.5 text-white shadow-2xl backdrop-blur cm-prime-classification lg:bottom-4 lg:left-4 lg:right-auto lg:w-80 lg:rounded-2xl lg:p-4 ${
        isMountain ? "border-[#EF5B65]/55" : "border-[#43C892]/55"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={`hidden text-[9px] font-black uppercase tracking-[0.2em] lg:block ${
              isMountain ? "text-[#FF9EA6]" : "text-[#9BE0CA]"
            }`}
          >
            Ligne franchie · la course continue
          </p>
          <h3 className="truncate text-[11px] font-black text-[#FFFDF4] lg:mt-1 lg:text-sm">
            {formatPrimeLabel(primeResult)} · classement
          </h3>
        </div>
        <span
          className={`hidden rounded-full px-2.5 py-1 text-[9px] font-black uppercase lg:inline-flex ${
            isMountain
              ? "bg-[#EF5B65]/15 text-[#FF9EA6]"
              : "bg-[#43C892]/15 text-[#9BE0CA]"
          }`}
        >
          Points
        </span>
        <button
          type="button"
          aria-expanded={expandedOnMobile}
          aria-label={
            expandedOnMobile
              ? "Réduire le classement"
              : "Afficher le top 5"
          }
          onClick={() => setExpandedOnMobile((current) => !current)}
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-xs font-black lg:hidden ${
            isMountain
              ? "border-[#EF5B65]/35 bg-[#EF5B65]/15 text-[#FF9EA6]"
              : "border-[#43C892]/35 bg-[#43C892]/15 text-[#9BE0CA]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`transition-transform ${
              expandedOnMobile ? "rotate-180" : ""
            }`}
          >
            ⌄
          </span>
        </button>
      </div>
      <ol className="mt-2 space-y-1 lg:mt-3 lg:space-y-1.5">
        {primeResult.classification.slice(0, 5).map((classified, index) => {
          const rider = riderById.get(classified.riderId);
          if (!rider) return null;
          return (
            <li
              key={classified.riderId}
              data-mobile-visibility={
                index >= 3 ? "expandable" : "always"
              }
              className={`grid grid-cols-[1.1rem_minmax(0,1fr)_auto] items-center gap-1.5 rounded-lg bg-white/[0.055] px-2 py-1.5 text-[9px] lg:grid-cols-[1.25rem_minmax(0,1fr)_auto] lg:gap-2 lg:px-2.5 lg:py-2 lg:text-[10px] ${
                index >= 3 && !expandedOnMobile ? "hidden lg:grid" : ""
              }`}
            >
              <span className="font-black text-[#F2C94C]">
                {classified.rank}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-black text-white">
                  {rider.name}
                </span>
                <span className="hidden truncate font-semibold text-[#8FA99D] lg:block">
                  {rider.teamName}
                </span>
              </span>
              <span className="font-black text-[#FFF4C4]">
                +{classified.points} pts
              </span>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

function formatPrimeLabel(primeResult: RacePrimeResult) {
  if (primeResult.prime.type === "intermediate_sprint") {
    return "Sprint intermédiaire";
  }
  return `GPM${primeResult.prime.category ? ` · Cat. ${primeResult.prime.category}` : ""}`;
}

export function RaceIncidentOverlay({
  incidents,
  riderById,
}: {
  incidents: RaceIncident[];
  riderById: Map<string, RiderSimulationInput>;
}) {
  const incident = incidents[0];
  if (!incident) return null;

  const affectedDetails = incident.riderIds
    .slice(0, 3)
    .map((riderId) => {
      const rider = riderById.get(riderId);
      if (!rider) return null;
      const name = rider.name.trim();
      const teamName = rider.teamName?.trim();
      // Individual incident labels already contain the rider's name. Keep
      // historical/generic labels and collective incidents identifiable too.
      if (incident.riderIds.length === 1 && name && incident.label.includes(name)) {
        return teamName;
      }
      return [name, teamName].filter(Boolean).join(" · ");
    })
    .filter(Boolean)
    .join(", ");
  const icon = {
    puncture: "◉",
    crosswind: "≋",
    crash_individual: "⚠",
    crash_mass: "⚠",
  }[incident.type];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`absolute left-1/2 top-[28%] z-50 -translate-x-1/2 rounded-2xl border px-4 py-3 text-center text-white shadow-2xl backdrop-blur cm-race-incident ${
        incident.type === "crosswind"
          ? "border-[#72D4B7]/45 bg-[#0B4A3B]/90"
          : "border-[#FF9EA6]/50 bg-[#531F27]/90"
      }`}
    >
      <span
        aria-hidden="true"
        className={`mx-auto block text-2xl leading-none ${
          incident.type === "puncture"
            ? "cm-incident-wheel"
            : incident.type === "crosswind"
              ? "cm-incident-wind"
              : "cm-incident-crash"
        }`}
      >
        {icon}
      </span>
      <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-[#FFF4C4]">
        {incident.label}
      </p>
      {affectedDetails ? (
        <p title={affectedDetails} className="mt-1 max-w-64 truncate text-[9px] font-bold text-white/75">
          {affectedDetails}
        </p>
      ) : null}
    </div>
  );
}

function getVisibleRiderIds({
  group,
  incidents,
  riderById,
  priorityRiderIds,
  maximumVisibleRiders,
}: {
  group: RaceGroupSnapshot;
  incidents: RaceIncident[];
  riderById: Map<string, RiderSimulationInput>;
  priorityRiderIds: string[];
  maximumVisibleRiders: number;
}) {
  const incidentRiderIds = new Set(
    incidents.flatMap((incident) => incident.riderIds)
  );
  const rolePriority: Record<RiderSimulationInput["role"], number> = {
    leader_sprinter: 6,
    leader: 5,
    protected_rider: 4,
    sprinter: 4,
    free_agent: 3,
    mountain_classification: 3,
    leadout: 2,
    domestique: 1,
    auto: 0,
  };

  const orderedRiderIds = [...group.riderIds]
    .sort((firstId, secondId) => {
      const first = riderById.get(firstId);
      const second = riderById.get(secondId);
      const firstScore =
        (incidentRiderIds.has(firstId) ? 100 : 0) +
        (first ? rolePriority[first.role] : 0);
      const secondScore =
        (incidentRiderIds.has(secondId) ? 100 : 0) +
        (second ? rolePriority[second.role] : 0);
      return secondScore - firstScore || firstId.localeCompare(secondId);
    });
  const visiblePriorityRiderIds = priorityRiderIds.filter((riderId) =>
    orderedRiderIds.includes(riderId),
  );
  return [
    ...visiblePriorityRiderIds,
    ...orderedRiderIds.filter(
      (riderId) => !visiblePriorityRiderIds.includes(riderId),
    ),
  ].slice(0, maximumVisibleRiders);
}

function getFinishRiderName(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;
  return `${parts[0].charAt(0)}. ${parts.at(-1)}`;
}

export function getGroupScreenPosition(
  group: RaceGroupSnapshot,
  groups: RaceGroupSnapshot[]
) {
  if (groups.length <= 1) return 84;

  const smallestGapSeconds = Math.min(
    ...groups.map((candidate) => candidate.gapToLeaderSeconds)
  );
  const largestGapSeconds = Math.max(
    ...groups.map((candidate) => candidate.gapToLeaderSeconds)
  );
  const gapRangeSeconds = largestGapSeconds - smallestGapSeconds;
  if (gapRangeSeconds <= 0) return 84;

  const normalizedGap = Math.sqrt(
    Math.max(
      0,
      (group.gapToLeaderSeconds - smallestGapSeconds) / gapRangeSeconds
    )
  );
  const availableSpan =
    groups.length <= 3
      ? Math.min(64, (groups.length - 1) * 28)
      : Math.min(74, (groups.length - 1) * 18);
  return Math.max(10, 84 - normalizedGap * availableSpan);
}

function getMassSprintPhase(metersRemaining: number) {
  if (metersRemaining > 2_000) return "Les trains se mettent en ordre";
  if (metersRemaining > 700) return "Les meilleurs trains prennent l’avantage";
  if (metersRemaining > 250) return "Les poissons-pilotes lancent leurs leaders";
  if (metersRemaining > 0) return "Les sprinteurs se disputent la victoire";
  return "Passages sur la ligne";
}
function getSmallGroupFinishPhase(metersRemaining: number) {
  if (metersRemaining > 3_000) return "Observation dans le groupe de tête";
  if (metersRemaining > 1_500) return "Premières attaques pour la victoire";
  if (metersRemaining > 1_000) return "Approche de la flamme rouge";
  if (metersRemaining > 500) return "Dernier kilomètre · la sélection se fait";
  if (metersRemaining > 200) return "Les accélérations se succèdent";

  if (metersRemaining > 50) return "Sprint pour la victoire";
  if (metersRemaining > 0) return "Roue contre roue jusqu’à la ligne";
  return "Victoire arrachée";
}

function getVisualSeedNumber(seed: string) {
  return [...seed].reduce(
    (total, character) => (total * 31 + character.charCodeAt(0)) >>> 0,
    7
  );
}

function getRaceSpectatorTeamPalettes(
  riderById: Map<string, RiderSimulationInput>,
) {
  const teamPalettes = new Map<
    string,
    { teamId: string; primaryColor: string; secondaryColor: string }
  >();
  for (const rider of riderById.values()) {
    if (teamPalettes.has(rider.teamId)) continue;
    teamPalettes.set(rider.teamId, {
      teamId: rider.teamId,
      primaryColor:
        rider.teamJersey?.primaryColor ?? rider.teamPrimaryColor,
      secondaryColor:
        rider.teamJersey?.secondaryColor ?? rider.teamSecondaryColor,
    });
  }
  return [...teamPalettes.values()].slice(0, 12);
}

function SprintLaneView({
  simulation,
  riderById,
  segment,
  metersRemaining,
  finalSegmentMeters,
  scenario,
  finishPassageProgress,
  weather,
}: {
  simulation: StageSimulationResult;
  riderById: Map<string, RiderSimulationInput>;
  segment: RaceCalendarStage["segments"][number];
  metersRemaining: number;
  finalSegmentMeters: number;
  scenario: ReturnType<typeof getFinalBattleScenario>;
  finishPassageProgress: number;
  weather: RaceWeather;
}) {
  const leadingFinishGroupRiderIds =
    getLeadingFinishGroupRiderIds(simulation);
  const battleRiderIds =
    leadingFinishGroupRiderIds.length > 0
      ? leadingFinishGroupRiderIds
      : scenario.contenderIds;
  const battleRiderSet = new Set(battleRiderIds);
  const allFinalists = simulation.results
    .filter(
      (result) =>
        result.status === "finished" &&
        battleRiderSet.has(result.riderId) &&
        riderById.has(result.riderId)
    )
    .sort(
      (first, second) =>
        (first.rank ?? 999) - (second.rank ?? 999)
    );
  const sprintBattle = buildSprintVisualBattle({
    riders: allFinalists.map((result) => riderById.get(result.riderId)!),
    results: allFinalists,
    seed: simulation.seed,
  });
  const favoriteRiderSet = new Set(sprintBattle.favoriteRiderIds);
  const orderedFavoriteRiderIds = allFinalists
    .filter((result) => favoriteRiderSet.has(result.riderId))
    .map((result) => result.riderId);
  const sprintRoster = orderSprintVisualLanes({
    seed: simulation.seed,
    roster: buildSprintVisualRoster({
      riders: allFinalists.map((result) => {
        const rider = riderById.get(result.riderId)!;
        return {
          id: rider.id,
          teamId: rider.teamId,
          role: rider.role,
        };
      }),
      favoriteRiderIds: orderedFavoriteRiderIds,
      requiredRiderIds: allFinalists
        .filter((result) => result.rank !== null && result.rank >= 1 && result.rank <= 3)
        .map((result) => result.riderId),
    }),
  });
  const visibleRiderSet = new Set(
    sprintRoster.flatMap((team) => team.riderIds)
  );
  const sprintLaneStep =
    sprintRoster.length <= 5
      ? 15.2
      : 68 / Math.max(1, sprintRoster.length - 1);
  const sprintTrainCount = sprintRoster.filter(
    (team) => team.leadoutRiderIds.length > 0
  ).length;
  const leadoutCount = sprintRoster.reduce(
    (total, team) => total + team.leadoutRiderIds.length,
    0
  );
  const visibleFinalists = allFinalists.filter((result) =>
    visibleRiderSet.has(result.riderId)
  );
  const contenderRiderIds = sprintRoster
    .flatMap((team) => team.contenderRiderIds ?? [team.contenderRiderId])
    .sort(
      (firstId, secondId) =>
        (allFinalists.find((result) => result.riderId === firstId)?.rank ?? 999) -
        (allFinalists.find((result) => result.riderId === secondId)?.rank ?? 999)
    );
  const contenderRiderSet = new Set(contenderRiderIds);
  const contenderResults = allFinalists.filter((result) =>
    contenderRiderSet.has(result.riderId)
  );
  const maximumGapToWinnerSeconds = Math.max(
    0,
    ...contenderResults.map((result) => result.gapToWinnerSeconds)
  );
  const sprintRoadMarkingMotion = getRaceRoadMarkingMotion({
    cycleDistance: 78,
    viewportDistance: 1_000,
    sceneryDurationSeconds: DEFAULT_RACE_WORLD_FLOW_DURATION_SECONDS,
  });
  const favoriteNames = sprintRoster
    .flatMap((team) => team.contenderRiderIds ?? [team.contenderRiderId])
    .map((riderId) => riderById.get(riderId)?.name.split(" ").at(-1))
    .filter((name): name is string => Boolean(name));
  const showFinishLine = metersRemaining <= FINISH_LINE_REVEAL_METERS;
  const winnerHasFinished = metersRemaining <= 0;
  const raceComplete = winnerHasFinished && finishPassageProgress >= 1;
  const phaseLabel = getMassSprintPhase(metersRemaining);
  const visualPhase = getMassSprintVisualPhase(metersRemaining);
  const isPhotoFinish =
    sprintBattle.dominantWinnerId === null &&
    getVisualSeedNumber(simulation.seed) % 3 === 0;
  const winnerResult = simulation.results.find(
    (result) => result.status === "finished" && result.rank === 1
  );
  const winner = winnerResult
    ? riderById.get(winnerResult.riderId)
    : null;

  return (
    <RaceVisualViewport
      className="h-[30rem] rounded-3xl border border-white/10 bg-[#2F3B37] shadow-inner shadow-black/40"
      data-sprint-visual-phase={visualPhase.phase}
      data-sprint-final-segment-meters={finalSegmentMeters}
      data-sprint-visible-riders={visibleFinalists.length}
    >
      <RoadTextureOverlay
        surface={segment.surface}
        isMoving={!raceComplete}
      />
      <FinishRoadsideInfrastructure mode="top" />
      <RaceMediaConvoy
        isMoving={!raceComplete}
        visualSeed={`${simulation.seed}:sprint-media`}
        groupPositions={FINISH_MEDIA_GROUP_POSITIONS}
        context="finish"
        showHelicopter={
          getVisualSeedNumber(`${simulation.seed}:sprint-helicopter`) % 5 === 0
        }
        mode="top"
      />
      <RaceWeatherOverlay weather={weather} />
      <div
        aria-hidden="true"
        className={`absolute inset-y-0 left-[84%] z-10 w-3 bg-[repeating-linear-gradient(0deg,#fff_0_8px,#17261E_8px_16px)] shadow-[0_0_24px_rgba(255,255,255,0.45)] transition-opacity duration-300 ${showFinishLine ? "opacity-100" : "opacity-0"}`}
      />
      <div className={`absolute left-[84%] top-0 z-30 -translate-x-[42%] rounded-b-lg bg-[#FFFDF4] px-2 py-1 text-[9px] font-black uppercase tracking-widest text-[#17261E] shadow-lg transition-opacity duration-300 ${showFinishLine ? "opacity-100" : "opacity-0"}`}>
        Arrivée
      </div>
      <FinishDistanceCounter metersRemaining={metersRemaining} />
      {shouldShowRaceRoadMarkings(segment.surface) ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 480"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full"
        >
          <path
            d="M -90 240 H 1090"
            fill="none"
            stroke="rgba(255,255,255,0.78)"
            strokeWidth="3"
            strokeDasharray="42 36"
            data-road-center-marking="classic"
            data-road-flow-direction="right-to-left"
            data-road-marking-motion="world-synchronized-responsive"
            data-road-marking-horizontal-cycle={sprintRoadMarkingMotion.cycleDistance}
            className={!raceComplete ? "cm-race-road-marking-svg" : ""}
            style={
              {
                "--cm-race-road-marking-cycle-distance":
                  sprintRoadMarkingMotion.cycleDistance,
                "--cm-race-road-marking-cycle-duration":
                  `${sprintRoadMarkingMotion.durationSeconds}s`,
              } as CSSProperties
            }
          />
        </svg>
      ) : null}
      <div className="absolute left-4 top-4 z-30 max-w-[58%] rounded-xl bg-[#071A17]/88 px-3 py-2 backdrop-blur">
        <p className="text-[10px] font-black uppercase tracking-widest text-[#F2C94C]">
          {phaseLabel}
        </p>
        <p className="mt-1 text-[10px] font-bold text-[#C1D3CA]">
          {contenderRiderIds.length} sprinteurs · {sprintTrainCount} train{sprintTrainCount > 1 ? "s" : ""} · {leadoutCount} poisson{leadoutCount > 1 ? "s" : ""}-pilote{leadoutCount > 1 ? "s" : ""}
        </p>
        {favoriteNames.length > 0 ? (
          <p className="mt-1 truncate text-[9px] font-bold text-[#FFF4C4]">
            Sprinteurs : {favoriteNames.join(" · ")}
          </p>
        ) : null}
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-[16%] w-40 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.08),transparent)] cm-sprint-wind"
      />

      {sprintRoster.map((team, teamIndex) => {
        const contender = riderById.get(team.contenderRiderId);
        if (!contender) return null;
        const laneTop = 13 + teamIndex * sprintLaneStep;
        return (
          <div
            key={team.teamId}
            aria-hidden="true"
            data-sprint-team-lane={team.teamId}
            className="absolute left-[21%] right-[13%] z-[9] border-t border-dashed border-white/10"
            style={{ top: `${laneTop}%` }}
          >
            <span
              className="absolute -left-1 -top-2.5 max-w-24 truncate rounded bg-[#071A17]/70 px-1.5 py-0.5 text-[7px] font-black uppercase tracking-wide text-white/55"
              style={{
                borderLeft: `3px solid ${contender.teamPrimaryColor}`,
              }}
            >
              {contender.teamName}
            </span>
          </div>
        );
      })}

      {visibleFinalists.map((result) => {
        const rider = riderById.get(result.riderId)!;
        const sprintTeam = sprintRoster.find((team) =>
          team.riderIds.includes(result.riderId)
        )!;
        const ownTeamIndex = sprintRoster.indexOf(sprintTeam);
        const memberIndex = sprintTeam.riderIds.indexOf(result.riderId);
        const isLeadout = sprintTeam.leadoutRiderIds.includes(result.riderId);
        const contenderIndex = contenderRiderIds.indexOf(result.riderId);
        const wheelTargetRiderId =
          sprintBattle.wheelTargetByRiderId[result.riderId] ?? null;
        const wheelTargetTeamIndex =
          !isLeadout && wheelTargetRiderId && visualPhase.phase !== "duel"
            ? sprintRoster.findIndex(
                (team) => (team.contenderRiderIds ?? [team.contenderRiderId])
                  .includes(wheelTargetRiderId)
              )
            : -1;
        const lane =
          wheelTargetTeamIndex >= 0
            ? wheelTargetTeamIndex
            : ownTeamIndex;
        const wheelFollowerIndex = wheelTargetRiderId
          ? contenderRiderIds
              .filter(
                (riderId) =>
                  sprintBattle.wheelTargetByRiderId[riderId] ===
                  wheelTargetRiderId
              )
              .indexOf(result.riderId)
          : -1;
        const wheelDraftOffset =
          wheelTargetTeamIndex >= 0
            ? 5.4 + Math.max(0, wheelFollowerIndex) * 4.8
            : 0;
        const finalTargetPosition = isLeadout
          ? 46
          : getMassSprintFinishPosition({
              contenderIndex,
              gapToWinnerSeconds: result.gapToWinnerSeconds,
              finishLinePosition: 84,
            });
        const frame = getMassSprintVisualFrame({
          metersRemaining,
          teamIndex: ownTeamIndex,
          teamCount: sprintRoster.length,
          memberIndex,
          memberCount: sprintTeam.riderIds.length,
          contenderIndex,
          contenderCount: contenderRiderIds.length,
          isLeadout,
          isDominantWinner:
            result.riderId === sprintBattle.dominantWinnerId,
          finalTargetPosition,
          visualSeed: getVisualSeedNumber(
            `${simulation.seed}:${result.riderId}`
          ),
        });
        const distanceSynchronizedApproachLeft =
          getFinalApproachDisplayPosition({
            desiredPosition:
              frame.position - wheelDraftOffset,
            metersRemaining,
            finishLinePosition: 84,
            rank: result.rank ?? contenderIndex + 1,
          });
        const left = isLeadout
          ? distanceSynchronizedApproachLeft
          : getFinishPassagePosition({
              approachPosition: distanceSynchronizedApproachLeft,
              rank: result.rank ?? contenderIndex + 1,
              riderCount: contenderRiderIds.length,
              gapToWinnerSeconds: result.gapToWinnerSeconds,
              maximumGapToWinnerSeconds,
              finishPassageProgress,
              finishLinePosition: 84,
              winnerHasFinished,
              sameTimeOrderIndex: getFinishSameTimeOrderIndex({
                rank: result.rank ?? contenderIndex + 1,
                gapToWinnerSeconds: result.gapToWinnerSeconds,
                results: contenderResults,
              }),
            });
        const riderHasFinished =
          !isLeadout && winnerHasFinished && left > 84;
        const wheelTarget = wheelTargetRiderId
          ? riderById.get(wheelTargetRiderId)
          : null;
        const riderLabel = isLeadout
          ? `PP · ${rider.name.split(" ").at(-1)}`
          : rider.name.split(" ").at(-1);

        return (
          <div
            key={result.riderId}
            data-finish-rider-id={result.riderId}
            data-finish-rank={result.rank}
            data-sprint-team-id={sprintTeam.teamId}
            data-sprint-rider-role={isLeadout ? "leadout" : "sprinter"}
            data-sprint-rider-phase={frame.phase}
            className="cm-race-motion-layer pointer-events-none absolute inset-0 z-20 transition-[transform,opacity] duration-150 ease-linear"
            style={{
              transform: `translate3d(${left}%, ${
                13 +
                lane * sprintLaneStep +
                frame.verticalOffset +
                (wheelTargetTeamIndex >= 0 ? 1.2 + (wheelFollowerIndex % 2) * 0.55 : 0)
              }%, 0)`,
              opacity: frame.opacity,
            }}
          >
            <div className="pointer-events-auto absolute left-0 top-0">
            <RaceRiderConditionTrigger rider={rider} className="block">
              <TopRaceCyclist
                rider={rider}
                isMoving={!raceComplete}
                celebrating={
                  result.riderId === winnerResult?.riderId &&
                  shouldWinnerCelebrate({
                    metersRemaining,
                    isPhotoFinish,
                  })
                }
              />
            </RaceRiderConditionTrigger>
            {frame.opacity > 0.15 ? (
              <span
                className={`absolute left-1/2 top-10 -translate-x-1/2 whitespace-nowrap rounded-full border px-2 py-1 text-[8px] font-black shadow-lg ${
                  isLeadout
                    ? "border-white/10 bg-[#071A17]/72 text-white/65"
                    : "border-[#F2C94C]/25 bg-[#071A17]/90 text-white"
                }`}
              >
                {riderHasFinished && result.rank !== null
                  ? `${result.rank}. ${riderLabel}`
                  : riderLabel}
                {!isLeadout && wheelTarget && visualPhase.phase !== "duel"
                  ? ` · roue de ${wheelTarget.name.split(" ").at(-1)}`
                  : ""}
              </span>
            ) : null}
            </div>
          </div>
        );
      })}
      {winnerHasFinished && !raceComplete ? (
        <FinishPassageOrder
          results={contenderResults}
          riderById={riderById}
          finishPassageProgress={finishPassageProgress}
          maximumGapToWinnerSeconds={maximumGapToWinnerSeconds}
        />
      ) : null}
      {raceComplete && winner ? (
        <FinishVictoryBanner winner={winner} />
      ) : null}
    </RaceVisualViewport>
  );
}
function FinishBattleView({
  simulation,
  riderById,
  segment,
  breakawayStillAhead,
  metersRemaining,
  finalSegmentMeters,
  scenario,
  finishPassageProgress,
  weather,
}: {
  simulation: StageSimulationResult;
  riderById: Map<string, RiderSimulationInput>;
  segment: RaceCalendarStage["segments"][number];
  breakawayStillAhead: boolean;
  metersRemaining: number;
  finalSegmentMeters: number;
  scenario: ReturnType<typeof getFinalBattleScenario>;
  finishPassageProgress: number;
  weather: RaceWeather;
}) {
  const battleRiderIds = scenario.contenderIds;
  const battleRiderSet = new Set(battleRiderIds);
  const roadSlopeOffset = getRaceRoadSlopeOffset(
    segment.averageGradientPct,
  );
  const roadDepthY = 70;
  const roadSlopeY = roadSlopeOffset * 5.2;
  const roadTopCenterY = Math.min(
    174,
    314 - roadDepthY - Math.abs(roadSlopeY),
  );
  const roadLeftY = roadTopCenterY + roadSlopeY;
  const roadRightY = roadTopCenterY - roadSlopeY;
  const roadBottomLeftY = roadLeftY + roadDepthY;
  const roadBottomRightY = roadRightY + roadDepthY;
  const finishRoadSlopePerX = (roadRightY - roadLeftY) / 1_000;
  const finishRoadMarkingPathScale = Math.hypot(1, finishRoadSlopePerX);
  const finishRoadYAtX = (x: number, depth = 0) =>
    roadLeftY + finishRoadSlopePerX * x + depth;
  const finishScenery = getRaceSceneryKind({
    seed: simulation.seed,
    segment,
    isFinish: true,
  });
  const finishRoadPatternId = "finish-road-surface";
  const battleDistance = Math.max(1, finalSegmentMeters);
  const battleProgress = Math.max(
    0,
    Math.min(1, (battleDistance - metersRemaining) / battleDistance)
  );
  const finalProgress = Math.max(
    0,
    Math.min(1, 1 - metersRemaining / Math.max(1, finalSegmentMeters))
  );
  const visibleBattleRiderIds = new Set(
    getVisibleFinalBattleRiderIds(scenario, battleProgress)
  );
  const allFinalists = simulation.results
    .filter(
      (result) =>
        result.status === "finished" &&
        battleRiderSet.has(result.riderId)
    )
    .sort(
      (first, second) =>
        (first.rank ?? 999) - (second.rank ?? 999)
    );
  const finalists = allFinalists.filter((result) =>
    visibleBattleRiderIds.has(result.riderId)
  );
  const showFinishLine = metersRemaining <= FINISH_LINE_REVEAL_METERS;
  const winnerHasFinished = metersRemaining <= 0;
  const raceComplete = winnerHasFinished && finishPassageProgress >= 1;
  const maximumGapToWinnerSeconds = Math.max(
    0,
    ...allFinalists.map((result) => result.gapToWinnerSeconds)
  );
  const finishRoadMarkingMotion = getRaceRoadMarkingMotion({
    cycleDistance: 76,
    viewportDistance: 1_000,
    sceneryDurationSeconds: DEFAULT_RACE_WORLD_FLOW_DURATION_SECONDS,
  });
  const entryGroupByRiderId = new Map(
    scenario.entryGroups.flatMap((group) =>
      [...group.riderIds]
        .sort(
          (firstRiderId, secondRiderId) =>
            getVisualSeedNumber(
              `${simulation.seed}:finish-entry:${firstRiderId}`,
            ) -
              getVisualSeedNumber(
                `${simulation.seed}:finish-entry:${secondRiderId}`,
              ) || firstRiderId.localeCompare(secondRiderId),
        )
        .map((riderId, riderIndex) => [
          riderId,
          { ...group, riderIndex },
        ] as const)
    )
  );
  const lateJoinerById = new Map(
    scenario.lateJoiners.map((lateJoiner) => [lateJoiner.riderId, lateJoiner])
  );
  const entryLeaderNames = scenario.entryLeaderIds
    .map((riderId) => riderById.get(riderId)?.name)
    .filter((name): name is string => Boolean(name));
  const entrySituationText = scenario.entryGroups
    .map((group) =>
      `${group.label} (${group.riderIds.length})${
        group.gapToLeaderSeconds > 0
          ? ` à +${formatGap(group.gapToLeaderSeconds)}`
          : " en tête"
      }`
    )
    .join(" · ");
  const decisiveMovementText =
    "Les accélérations se répondent, sans qu’aucun coureur ne parvienne encore à faire la différence.";
  const spectatorTeamPalettes = useMemo(
    () => getRaceSpectatorTeamPalettes(riderById),
    [riderById],
  );
  const finishMediaRoadGeometry = useMemo(
    () => ({
      leftPct: (roadLeftY / 320) * 100,
      rightPct: (roadRightY / 320) * 100,
      depthPct: (roadDepthY / 320) * 100,
    }),
    [roadDepthY, roadLeftY, roadRightY],
  );
  const winnerResult = simulation.results.find(
    (result) => result.status === "finished" && result.rank === 1
  );
  const runnerUpResult = simulation.results.find(
    (result) => result.status === "finished" && result.rank === 2
  );
  const winner = winnerResult
    ? riderById.get(winnerResult.riderId)
    : null;
  const runnerUp = runnerUpResult
    ? riderById.get(runnerUpResult.riderId)
    : null;
  const isPhotoFinish =
    runnerUpResult?.gapToWinnerSeconds === 0 &&
    getVisualSeedNumber(simulation.seed) % 3 === 0;

  return (
    <div>
    <RaceVisualViewport className="h-80 rounded-3xl border border-white/10 bg-[linear-gradient(#8BCAD7_0_45%,#91B879_45%_100%)] shadow-inner shadow-black/30">
      <div aria-hidden="true" className="absolute left-8 top-7 h-14 w-14 rounded-full bg-[#FFF2B5] opacity-80 blur-sm" />
      <RaceSceneryBackdrop kind={finishScenery} isMoving={!raceComplete} showSpectators={false} />
      <svg aria-hidden="true" viewBox="0 0 1000 320" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <RoadSurfaceDefinition
          id={finishRoadPatternId}
          surface={segment.surface}
          isMoving={!raceComplete}
        />
        <path
          d={`M -30 ${finishRoadYAtX(-30, roadDepthY)} L 1030 ${finishRoadYAtX(1030, roadDepthY)} L 1030 320 L -30 320 Z`}
          fill="#5F8658"
          data-road-foreground="sloped"
        />
        <path
          d={`M -30 ${finishRoadYAtX(-30)} L 1030 ${finishRoadYAtX(1030)}`}
          fill="none"
          stroke="#557450"
          strokeWidth="26"
        />
        <path
          d={`M -30 ${finishRoadYAtX(-30)} L 1030 ${finishRoadYAtX(1030)}`}
          fill="none"
          stroke="#C8B889"
          strokeWidth="16"
          data-road-edge="upper-grass"
        />
        <path
          d={`M -30 ${finishRoadYAtX(-30)} L 1030 ${finishRoadYAtX(1030)} L 1030 ${finishRoadYAtX(1030, roadDepthY)} L -30 ${finishRoadYAtX(-30, roadDepthY)} Z`}
          fill={segment.surface === "cobbles" ? `url(#${finishRoadPatternId})` : `url(#${finishRoadPatternId}-asphalt)`}
          data-road-bounds="parallel"
          data-road-slope-offset={roadSlopeOffset}
        />
        {shouldShowRaceRoadMarkings(segment.surface) ? (
          <path
            d={`M -90 ${finishRoadYAtX(-90, roadDepthY * 0.52)} L 1090 ${finishRoadYAtX(1090, roadDepthY * 0.52)}`}
            fill="none"
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="4"
            strokeDasharray={`${42 * finishRoadMarkingPathScale} ${34 * finishRoadMarkingPathScale}`}
            data-road-flow-direction="right-to-left"
            data-road-marking-motion="world-synchronized"
            data-road-marking-horizontal-cycle={finishRoadMarkingMotion.cycleDistance}
            className={!raceComplete ? "cm-race-road-marking-svg" : ""}
            style={
              {
                "--cm-race-road-marking-cycle-distance":
                  finishRoadMarkingMotion.cycleDistance *
                  finishRoadMarkingPathScale,
                "--cm-race-road-marking-cycle-duration":
                  `${finishRoadMarkingMotion.durationSeconds}s`,
              } as CSSProperties
            }
          />
        ) : null}
        {[0, roadDepthY].map((depth) => (
          <path
            key={`edge-${depth}`}
            d={`M -30 ${finishRoadYAtX(-30, depth)} L 1030 ${finishRoadYAtX(1030, depth)}`}
            fill="none"
            stroke="rgba(16,32,27,0.58)"
            strokeWidth="5"
          />
        ))}
      </svg>
      <RaceBiotopeForeground
        kind={finishScenery}
        roadLeftY={roadBottomLeftY}
        roadRightY={roadBottomRightY}
        isMoving={!raceComplete}
      />
      <RaceRoadsideCrowd
        show
        isMoving={!raceComplete}
        roadLeftY={roadLeftY}
        roadRightY={roadRightY}
        roadDepthY={roadDepthY}
        terrain={segment.terrain}
        teamPalettes={spectatorTeamPalettes}
      />
      <RaceMediaConvoy
        isMoving={!raceComplete}
        visualSeed={`${simulation.seed}:finish-media`}
        groupPositions={FINISH_MEDIA_GROUP_POSITIONS}
        roadGeometry={finishMediaRoadGeometry}
        context="finish"
        showHelicopter={
          getVisualSeedNumber(`${simulation.seed}:finish-helicopter`) % 3 === 0
        }
      />
      <RaceWeatherOverlay weather={weather} />
      <FinishRoadsideInfrastructure mode="side" roadLeftY={roadLeftY} roadRightY={roadRightY} />
      <div
        aria-hidden="true"
        className={`absolute inset-y-0 left-[86%] z-10 w-2 bg-[repeating-linear-gradient(0deg,#FFFDF4_0_7px,#17261E_7px_14px)] shadow-[0_0_20px_rgba(255,255,255,0.4)] transition-opacity duration-300 ${showFinishLine ? "opacity-100" : "opacity-0"}`}
      />
      <div className={`absolute left-[86%] top-0 z-30 -translate-x-[42%] rounded-b-lg bg-[#FFFDF4] px-2 py-1 text-[9px] font-black uppercase tracking-widest text-[#17261E] shadow-lg transition-opacity duration-300 ${showFinishLine ? "opacity-100" : "opacity-0"}`}>
        Arrivée
      </div>
      <FinishDistanceCounter metersRemaining={metersRemaining} />
      <div className="absolute left-4 top-4 z-20 max-w-[55%] rounded-xl bg-[#071A17]/86 px-3 py-2 text-white backdrop-blur">
        <p className="text-[10px] font-black uppercase tracking-widest text-[#F2C94C]">
          {getSmallGroupFinishPhase(metersRemaining)}
        </p>
        <p className="mt-1 text-[10px] font-bold text-[#C1D3CA]">
          {scenario.entryLeaderIds.length} à l’entrée · {allFinalists.length} coureurs dans le final · {terrainLabel(segment.terrain)} {segment.averageGradientPct > 0 ? "+" : ""}{segment.averageGradientPct} %{segment.surface === "cobbles" ? " · pavés" : ""}
        </p>
        {breakawayStillAhead ? (
          <p className="mt-1 text-[9px] font-bold text-[#FFF4C4]">
            L’échappée joue la gagne.
          </p>
        ) : null}
      </div>

      {finalists.map((result) => {
        const rider = riderById.get(result.riderId)!;
        const lateJoiner = lateJoinerById.get(result.riderId);
        const finalIndex = allFinalists.findIndex(
          (candidate) => candidate.riderId === result.riderId
        );
        const riderRank = result.rank ?? finalIndex + 1;
        const entryGroup = entryGroupByRiderId.get(result.riderId);
        const formationIndex = entryGroup?.riderIndex ?? finalIndex;
        const riderVisualSeed = getVisualSeedNumber(
          `${simulation.seed}:finish-rider:${result.riderId}`,
        );
        const entryPosition = getFinalGroupEntryPosition({
          groupGapSeconds:
            entryGroup?.gapToLeaderSeconds ??
            lateJoiner?.gapToLeaderSeconds ??
            0,
          riderIndex: formationIndex,
          groupSize: entryGroup?.riderIds.length ?? allFinalists.length,
        });
        const finishApproachPosition = getFinalApproachPosition({
          rank: riderRank,
          gapToWinnerSeconds: result.gapToWinnerSeconds,
          finishLinePosition: 86,
        });
        const approachLeft = getSmallGroupFinishPosition({
          riderIndex: finalIndex,
          riderCount: allFinalists.length,
          finalProgress,
          battleProgress,
          visualSeed: riderVisualSeed,
          hasFinished: false,
          finishLinePosition: 86,
          entryPositionOverride: entryPosition,
          finishPositionOverride: finishApproachPosition,
        });
        const lineSafeApproachLeft = metersRemaining > 0
          ? Math.min(approachLeft, 85.65)
          : riderRank === 1
            ? 86
            : approachLeft;
        const left = getFinishPassagePosition({
          approachPosition: lineSafeApproachLeft,
          rank: riderRank,
          riderCount: allFinalists.length,
          gapToWinnerSeconds: result.gapToWinnerSeconds,
          maximumGapToWinnerSeconds,
          finishPassageProgress,
          finishLinePosition: 86,
          winnerHasFinished,
          sameTimeOrderIndex: getFinishSameTimeOrderIndex({
            rank: riderRank,
            gapToWinnerSeconds: result.gapToWinnerSeconds,
            results: allFinalists,
          }),
        });
        const riderHasFinished = winnerHasFinished && left > 86;
        const finishLaneOffsetY = getFinishLaneOffset({
          riderIndex: formationIndex,
          roadDepth: roadDepthY,
        });
        const attackProgress = getSmallGroupAttackProgress({
          riderIndex: finalIndex,
          finalProgress,
          visualSeed: riderVisualSeed,
        });
        const roadY =
          roadLeftY +
          (roadRightY - roadLeftY) * (left / 100) +
          roadDepthY * 0.55 +
          finishLaneOffsetY;
        const riderStatus = riderHasFinished
          ? result.rank === 1
            ? "Vainqueur"
            : result.gapToWinnerSeconds === 0
              ? `${result.rank}. · MT`
              : `${result.rank}. · +${formatGap(result.gapToWinnerSeconds)}`
          : entryGroup &&
              entryGroup.gapToLeaderSeconds > 0 &&
              battleProgress < 0.35
            ? `${entryGroup.label} · +${formatGap(entryGroup.gapToLeaderSeconds)}`
            : lateJoiner && battleProgress < 0.58
              ? `Recollage · +${formatGap(lateJoiner.gapToLeaderSeconds)}`
              : attackProgress >= 0.42
                ? "Accélération"
                : battleProgress >= 0.55
                  ? "Effort maximal"
                  : "Groupe de tête";
        return (
          <div
            key={result.riderId}
            data-finish-rider-id={result.riderId}
            data-finish-rank={riderHasFinished ? result.rank : undefined}
            data-finish-lane-offset={finishLaneOffsetY}
            data-finish-status={riderHasFinished ? "finished" : "racing"}
            className="cm-race-motion-layer pointer-events-none absolute inset-0 z-20 transition-transform duration-150 ease-linear"
            style={{
              transform: `translate3d(${left}%, ${(roadY / 320) * 100}%, 0)`,
              zIndex: 30 + Math.round(finishLaneOffsetY),
            }}
          >
            <div className="pointer-events-auto absolute left-0 top-0 -translate-x-1/2 -translate-y-full">
            <RaceRiderConditionTrigger rider={rider} className="block">
              <SideRaceCyclist
                rider={rider}
                isMoving={!raceComplete}
                ridingPose={
                  segment.terrain === "climb" &&
                  !riderHasFinished &&
                  finalIndex % 3 === 0
                    ? "standing"
                    : "seated"
                }
                celebrating={
                  result.riderId === winnerResult?.riderId &&
                  shouldWinnerCelebrate({
                    metersRemaining,
                    isPhotoFinish,
                  })
                }
                className="h-11 w-20"
              />
            </RaceRiderConditionTrigger>
            <div className={`absolute left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-lg border px-1.5 py-1 text-center shadow-lg backdrop-blur-sm ${formationIndex % 2 === 0 ? "-top-8" : "top-12"} ${result.rank === 1 && riderHasFinished ? "border-[#F2C94C] bg-[#071A17]/96" : "border-white/20 bg-[#071A17]/90"}`}>
              <span className="flex items-center gap-1 text-[9px] font-black text-white">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/50"
                  style={{
                    background: `linear-gradient(135deg, ${rider.teamPrimaryColor} 0 55%, ${rider.teamSecondaryColor} 55% 100%)`,
                  }}
                />
                {getFinishRiderName(rider.name)}
              </span>
              <span className="mt-0.5 block text-[7px] font-black uppercase tracking-wide text-[#C1D3CA]">
                {riderStatus}
              </span>
            </div>
            </div>
          </div>
        );
      })}
      {winnerHasFinished && !raceComplete ? (
        <FinishPassageOrder
          results={allFinalists}
          riderById={riderById}
          finishPassageProgress={finishPassageProgress}
          maximumGapToWinnerSeconds={maximumGapToWinnerSeconds}
        />
      ) : null}
      {raceComplete && winner ? (
        <FinishVictoryBanner winner={winner} />
      ) : null}
    </RaceVisualViewport>
    <div className="mt-3 grid gap-2 sm:grid-cols-3">
      <FinishScenarioStep
        label="Entrée du tronçon"
        text={entrySituationText || `${scenario.entryGroupLabel} : ${formatRiderNames(entryLeaderNames)} ouvre la route.`}
        active={battleProgress === 0}
      />
      <FinishScenarioStep
        label="Mouvement décisif"
        text={decisiveMovementText || `Les attaques se font uniquement entre les ${battleRiderIds.length} coureurs déjà présents en tête.`}
        active={battleProgress > 0 && !raceComplete}
      />
      <FinishScenarioStep
        label="Verdict sur la ligne"
        text={raceComplete && winner
          ? `Victoire de ${winner.name} pour ${winner.teamName}${runnerUp ? ` devant ${runnerUp.name}` : ""}. Tous les coureurs du final ont franchi la ligne.`
          : winnerHasFinished
            ? "Le vainqueur a franchi la ligne, les autres coureurs du final arrivent à leur tour."
            : "Le classement reste masqué jusqu'au franchissement de la ligne."}
        active={winnerHasFinished}
      />
    </div>
    </div>
  );
}

function FinishPassageOrder({
  results,
  riderById,
  finishPassageProgress,
  maximumGapToWinnerSeconds,
}: {
  results: StageSimulationResult["results"];
  riderById: Map<string, RiderSimulationInput>;
  finishPassageProgress: number;
  maximumGapToWinnerSeconds: number;
}) {
  const passageDurationSeconds =
    getFinishPassageDurationMs(maximumGapToWinnerSeconds) / 1_000;
  const elapsedSeconds = finishPassageProgress * passageDurationSeconds;
  const passedResults = results
    .filter(
      (result) =>
        result.status === "finished" &&
        result.rank !== null &&
        getFinishVisualCrossingTimeSeconds({
          rank: result.rank,
          gapToWinnerSeconds: result.gapToWinnerSeconds,
          sameTimeOrderIndex: getFinishSameTimeOrderIndex({
            rank: result.rank,
            gapToWinnerSeconds: result.gapToWinnerSeconds,
            results,
          }),
        }) <= elapsedSeconds + Number.EPSILON
    )
    .sort(
      (first, second) =>
        (first.rank ?? Number.MAX_SAFE_INTEGER) -
        (second.rank ?? Number.MAX_SAFE_INTEGER)
    )
    .slice(0, 5);

  if (passedResults.length === 0) return null;

  return (
    <div
      aria-live="polite"
      data-finish-official-order
      className="absolute bottom-3 right-3 z-40 w-48 rounded-xl border border-[#F2C94C]/45 bg-[#071A17]/94 px-3 py-2 text-white shadow-2xl backdrop-blur"
    >
      <p className="text-[8px] font-black uppercase tracking-[0.16em] text-[#F2C94C]">
        Passage officiel
      </p>
      <ol className="mt-1 space-y-0.5">
        {passedResults.map((result) => {
          const rider = riderById.get(result.riderId);
          if (!rider || result.rank === null) return null;
          return (
            <li
              key={result.riderId}
              data-finish-official-rank={result.rank}
              className="flex items-center gap-1.5 text-[9px] font-black"
            >
              <span className="w-4 text-right tabular-nums text-[#FFF4C4]">
                {result.rank}.
              </span>
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full border border-white/45"
                style={{
                  background: `linear-gradient(135deg, ${rider.teamPrimaryColor} 0 55%, ${rider.teamSecondaryColor} 55% 100%)`,
                }}
              />
              <span className="min-w-0 flex-1 truncate">
                {getFinishRiderName(rider.name)}
              </span>
              <span className="text-[8px] text-[#9BE0CA]">
                {result.rank === 1
                  ? ""
                  : result.gapToWinnerSeconds === 0
                    ? "MT"
                    : `+${formatGap(result.gapToWinnerSeconds)}`}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function FinishVictoryBanner({
  winner,
}: {
  winner: RiderSimulationInput;
}) {
  return (
    <div data-finish-winner-id={winner.id} className="absolute bottom-4 left-1/2 z-40 w-[min(92%,34rem)] -translate-x-1/2 rounded-2xl border border-[#F2C94C]/70 bg-[#071A17]/95 px-5 py-3 text-center text-white shadow-2xl backdrop-blur">
      <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#F2C94C]">
        Résultat officiel
      </p>
      <p className="mt-1 flex items-center justify-center gap-2 text-base font-black sm:text-lg">
        <span
          aria-hidden="true"
          className="h-4 w-4 shrink-0 rounded-full border border-white/60"
          style={{
            background: `linear-gradient(135deg, ${winner.teamPrimaryColor} 0 55%, ${winner.teamSecondaryColor} 55% 100%)`,
          }}
        />
        <span>Victoire de {winner.name} pour {winner.teamName}</span>
      </p>
    </div>
  );
}

function FinishScenarioStep({
  label,
  text,
  active,
}: {
  label: string;
  text: string;
  active: boolean;
}) {
  return (
    <article className={`rounded-xl border px-3 py-2.5 transition ${active ? "border-[#F2C94C]/55 bg-[#F2C94C]/12" : "border-white/10 bg-white/[0.045]"}`}>
      <p className={`text-[9px] font-black uppercase tracking-widest ${active ? "text-[#F2C94C]" : "text-[#7E9B8F]"}`}>
        {label}
      </p>
      <p className="mt-1 text-[10px] font-bold leading-4 text-[#C8D7D0]">
        {text}
      </p>
    </article>
  );
}

function formatRiderNames(names: string[]) {
  if (names.length === 0) return "Le groupe de tête";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} et ${names[1]}`;
  return `${names.slice(0, 2).join(", ")} et ${names.length - 2} autre${names.length > 3 ? "s" : ""}`;
}

function FinishDistanceCounter({
  metersRemaining,
}: {
  metersRemaining: number;
}) {
  const display =
    metersRemaining >= 1_000
      ? `${(metersRemaining / 1_000).toFixed(1)} km`
      : `${metersRemaining} m`;

  return (
    <div className="absolute right-4 top-4 z-30 rounded-xl border border-white/20 bg-[#071A17]/90 px-4 py-2 text-right text-white shadow-xl backdrop-blur">
      <p className="text-[9px] font-black uppercase tracking-widest text-[#9BE0CA]">
        Jusqu’à la ligne
      </p>
      <p className="mt-0.5 text-lg font-black tabular-nums text-[#FFF4C4]">
        {display}
      </p>
    </div>
  );
}

export function RaceGapLine({
  groups,
  riderById,
  ownRiderIds = EMPTY_OWN_RIDER_IDS,
}: {
  groups: RaceGroupSnapshot[];
  riderById: Map<string, RiderSimulationInput>;
  ownRiderIds?: ReadonlySet<string>;
}) {
  const entries = buildRaceGapLine(groups);
  const compact =
    getRaceGroupLayoutDensity(entries.length) === "compact";

  return (
    <section
      aria-labelledby="race-gap-line-title"
      className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]"
    >
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div>
          <p
            id="race-gap-line-title"
            className="text-xs font-black uppercase tracking-[0.16em] text-[#72D4B7]"
          >
            Ordre et écarts en course
          </p>
          <p className="mt-1 text-[11px] font-semibold text-[#91A99E]">
            De gauche à droite · tous les écarts sont mesurés depuis la tête
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wide text-[#B7CAC1]">
            {entries.length} groupe
            {entries.length > 1 ? "s" : ""}
          </span>
          {entries.length > 1 ? (
            <span className="text-[10px] font-black uppercase tracking-wide text-[#F2C94C]">
              Défiler →
            </span>
          ) : null}
        </div>
      </header>
      <div
        role="region"
        aria-label="Groupes classés de la tête vers l’arrière de la course"
        tabIndex={0}
        className="overflow-x-auto overscroll-x-contain px-5 pb-5 pt-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#72D4B7]"
      >
        <ol className="flex min-w-max snap-x snap-mandatory items-stretch">
          {entries.map((entry, index) => (
            <li
              key={entry.group.id}
              className={`flex shrink-0 snap-start flex-col ${
                compact
                  ? "w-[13rem] pr-3 sm:w-[14rem]"
                  : "w-[17rem] pr-4 sm:w-[19rem]"
              }`}
            >
              <div className="mb-3 flex h-10 items-center">
                <span
                  aria-hidden="true"
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-[11px] font-black ${
                    entry.position === 1
                      ? "border-[#F2C94C] bg-[#F2C94C] text-[#071A17]"
                      : "border-[#72D4B7]/55 bg-[#102B25] text-[#9BE0CA]"
                  }`}
                >
                  {entry.position}
                </span>
                <span
                  className={`ml-2 shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black tabular-nums ${
                    entry.gapToLeaderSeconds === 0
                      ? "bg-[#F2C94C]/15 text-[#F7DA73]"
                      : "bg-[#72D4B7]/10 text-[#9BE0CA]"
                  }`}
                >
                  {entry.gapToLeaderSeconds === 0
                    ? "TÊTE"
                    : `+${formatGap(entry.gapToLeaderSeconds)}`}
                </span>
                {index < entries.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="relative ml-2 h-px flex-1 bg-[#72D4B7]/35"
                  >
                    <span
                      data-race-gap-arrow="on-line"
                      className="absolute right-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 translate-x-0.5 rotate-45 border-r-2 border-t-2 border-[#72D4B7]/70"
                    />
                  </span>
                ) : null}
              </div>
              <RaceGroupCard
                group={entry.group}
                riderById={riderById}
                ownRiderIds={ownRiderIds}
                gapToLeaderSeconds={
                  entry.gapToLeaderSeconds
                }
                compact={compact}
              />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function RaceGroupCard({
  group,
  riderById,
  ownRiderIds,
  gapToLeaderSeconds,
  compact,
}: {
  group: RaceGroupSnapshot;
  riderById: Map<string, RiderSimulationInput>;
  ownRiderIds: ReadonlySet<string>;
  gapToLeaderSeconds: number;
  compact: boolean;
}) {
  const displayRiderIds = useMemo(
    () => prioritizeOwnRaceGroupRiders(group.riderIds, ownRiderIds),
    [group.riderIds, ownRiderIds],
  );
  const isRaceLeader =
    gapToLeaderSeconds === 0;
  const displayLabel = getRaceGroupDisplayLabel({
    type: group.type,
    riderCount: group.riderIds.length,
    gapToLeaderSeconds,
    fallbackLabel: group.label,
  });

  return (
    <article
      aria-label={`${displayLabel}, ${
        isRaceLeader
          ? "en tête"
          : `à ${formatGap(gapToLeaderSeconds)} de la tête`
      }`}
      className={`flex flex-1 flex-col rounded-2xl border ${
        compact ? "min-h-[10.5rem] p-3" : "min-h-[15rem] p-4"
      } ${
        isRaceLeader
          ? "border-[#F2C94C]/35 bg-[#F2C94C]/[0.065]"
          : "border-white/10 bg-white/[0.045]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-black text-white">
            {displayLabel}
          </p>
          <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-[#759286]">
            {group.riderIds.length} coureur
            {group.riderIds.length > 1 ? "s" : ""} · énergie moy. {Math.round(group.averageEnergy)} %
          </p>
        </div>
        <span className="rounded-full bg-white/[0.065] px-2.5 py-1 text-[9px] font-black uppercase tracking-wide text-[#AFC6BB]">
          {groupTypeLabel(group)}
        </span>
      </div>
      <ul
        className={`flex-1 overflow-y-auto pr-1 font-semibold text-[#B7CAC1] ${
          compact
            ? "mt-2 max-h-28 space-y-1 text-[11px]"
            : "mt-3 max-h-44 space-y-1.5 text-xs"
        }`}
      >
        {displayRiderIds.map((id) => {
          const rider = riderById.get(id);

          if (!rider) {
            return null;
          }

          return (
            <li
              key={id}
              data-race-group-rider={id}
              data-race-group-own-rider={ownRiderIds.has(id) ? "true" : undefined}
            >
              <RaceRiderConditionTrigger
                rider={rider}
                className="flex w-full items-center gap-2 rounded-md py-1 text-left hover:bg-white/10"
              >
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full border"
                  style={{
                    backgroundColor: rider.teamPrimaryColor,
                    borderColor: rider.teamSecondaryColor,
                  }}
                />
                <span className={`min-w-0 truncate ${ownRiderIds.has(id) ? "font-black text-[#FFF4C4]" : ""}`}>{rider.name}</span>
                <span className="shrink-0 text-[9px] font-black uppercase text-[#78978A]">
                  {getTeamMonogram(rider.teamName)}
                </span>
                <span className="ml-auto text-[9px] font-black uppercase text-[#6F8C80]">
                  {RACE_ROLE_LABELS[rider.role]}
                </span>
              </RaceRiderConditionTrigger>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function groupTypeLabel(group: RaceGroupSnapshot) {
  if (group.type === "peloton" && group.riderIds.length < 12) {
    return "Groupe";
  }

  switch (group.type) {
    case "breakaway":
      return "Échappée";
    case "chase":
      return "Poursuite";
    case "peloton":
      return "Peloton";
    case "dropped":
      return "Attardés";
    case "time_trial":
      return "Chrono";
  }
}

function RaceCommentary({ commentary }: { commentary: string[] }) {
  return (
    <aside className="rounded-2xl border border-[#F2C94C]/20 bg-[#F2C94C]/[0.06] p-5">
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F2C94C]">
        Radio course
      </p>
      <ol className="mt-4 space-y-3">
        {commentary.map((message, index) => (
          <li key={`${index}-${message}`} className="flex gap-3 text-sm font-semibold leading-5 text-[#E1E9E4]">
            <span className="mt-0.5 text-[#F2C94C]">●</span>
            {message}
          </li>
        ))}
      </ol>
    </aside>
  );
}

export function buildLiveClassificationRows({
  snapshot,
  officialResults,
  isRaceFinished,
}: {
  snapshot: StageSimulationResult["timeline"][number];
  officialResults: StageSimulationResult["results"];
  isRaceFinished: boolean;
}) {
  const provisionalRows = snapshot.groups.flatMap((group) =>
    group.riderIds.map((riderId) => ({
      riderId,
      group,
    }))
  );

  if (!isRaceFinished) {
    return provisionalRows.map((row, index) => ({
      ...row,
      position: index + 1,
      gapToLeaderSeconds: row.group.gapToLeaderSeconds,
    }));
  }

  const officialResultByRiderId = new Map(
    officialResults
      .filter(
        (result) => result.status === "finished" && result.rank !== null
      )
      .map((result) => [result.riderId, result] as const)
  );
  const officialRows = [...provisionalRows].sort((first, second) => {
    const firstRank =
      officialResultByRiderId.get(first.riderId)?.rank ??
      Number.MAX_SAFE_INTEGER;
    const secondRank =
      officialResultByRiderId.get(second.riderId)?.rank ??
      Number.MAX_SAFE_INTEGER;
    return firstRank - secondRank;
  });

  return officialRows.map((row, index) => {
    const result = officialResultByRiderId.get(row.riderId);
    return {
      ...row,
      position: result?.rank ?? index + 1,
      gapToLeaderSeconds:
        result?.gapToWinnerSeconds ?? row.group.gapToLeaderSeconds,
    };
  });
}

function LiveClassification({
  snapshot,
  riderById,
  officialResults,
  isRaceFinished,
}: {
  snapshot: StageSimulationResult["timeline"][number];
  riderById: Map<string, RiderSimulationInput>;
  officialResults: StageSimulationResult["results"];
  isRaceFinished: boolean;
}) {
  const [showAllRiders, setShowAllRiders] = useState(false);
  const rows = buildLiveClassificationRows({
    snapshot,
    officialResults,
    isRaceFinished,
  });

  return (
    <div className="p-5 sm:p-8">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-[#72D4B7]">
            {isRaceFinished ? "Classement officiel" : "Situation en course"}
          </p>
          <p className="mt-1 text-sm font-semibold text-[#91A99E]">
            {isRaceFinished
              ? "Ordre validé à l’arrivée"
              : `Ordre provisoire au km ${formatDistance(snapshot.completedDistanceKm)}`}
          </p>
        </div>
        <span
          className={
            isRaceFinished
              ? "rounded-full bg-[#72D4B7]/15 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#72D4B7]"
              : "rounded-full bg-[#EF5B65]/15 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#FF9EA6]"
          }
        >
          {isRaceFinished ? "✓ Arrivée" : "● Live"}
        </span>
      </div>
      <div className="overflow-hidden rounded-2xl border border-white/10">
        <table className="w-full border-collapse text-left">
          <thead className="bg-white/[0.06] text-[10px] font-black uppercase tracking-widest text-[#809D90]">
            <tr><th className="px-4 py-3">Position</th><th className="px-4 py-3">Coureur</th><th className="px-4 py-3">Groupe</th><th className="px-4 py-3 text-right">Écart</th></tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {(showAllRiders ? rows : rows.slice(0, 20)).map(({ riderId, group, position, gapToLeaderSeconds }) => {
              const rider = riderById.get(riderId)!;
              return (
                <tr key={riderId} className="bg-white/[0.025] text-sm font-semibold">
                  <td className="px-4 py-3 font-black text-[#F2C94C]">{position}</td>
                  <td className="px-4 py-3">
                    <RaceRiderConditionTrigger rider={rider} className="text-left hover:underline">
                      {rider.name}
                    </RaceRiderConditionTrigger>
                  </td>
                  <td className="px-4 py-3 text-[#94ADA2]">
                    {getRaceGroupDisplayLabel({
                      type: group.type,
                      riderCount: group.riderIds.length,
                      gapToLeaderSeconds: group.gapToLeaderSeconds,
                      fallbackLabel: group.label,
                    })}
                  </td>
                  <td className="px-4 py-3 text-right font-black">{gapToLeaderSeconds ? `+${formatGap(gapToLeaderSeconds)}` : "Tête"}</td>
                </tr>
              );
            })}
            {snapshot.abandonments.map((abandonment) => {
              const rider = riderById.get(abandonment.riderId)!;
              return (
                <tr key={abandonment.riderId} className="bg-[#EF5B65]/[0.07] text-sm font-semibold">
                  <td className="px-4 py-3 font-black text-[#FF9EA6]">—</td>
                  <td className="px-4 py-3">
                    <RaceRiderConditionTrigger rider={rider} className="text-left hover:underline">
                      {rider.name}
                    </RaceRiderConditionTrigger>
                  </td>
                  <td className="px-4 py-3 text-[#FF9EA6]">
                    {abandonment.reason === "tour_wear" ? "Abandon sur usure" : <>Abandon · {abandonment.injury.label}</>}
                  </td>
                  <td className="px-4 py-3 text-right font-black text-[#FF9EA6]">DNF</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length > 20 ? (
          <button
            type="button"
            aria-expanded={showAllRiders}
            onClick={() => setShowAllRiders(!showAllRiders)}
            className="w-full border-t border-white/10 px-4 py-3 text-xs font-bold text-[#9BE0CA] hover:bg-white/5"
          >
            {showAllRiders ? "Afficher les 20 premiers" : `Afficher les ${rows.length} coureurs`}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Classification({
  simulation,
  riderById,
  tourStandings,
}: {
  simulation: StageSimulationResult;
  riderById: Map<string, RiderSimulationInput>;
  tourStandings: StageRaceStandings | null;
}) {
  const [classificationView, setClassificationView] = useState<
    "stage" | "general"
  >("stage");
  const winnerTime = simulation.results[0].elapsedTimeSeconds;
  const resolvedView = tourStandings ? classificationView : "stage";

  return (
    <div className="p-5 sm:p-8">
      {tourStandings ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-[#72D4B7]">
              Course par étapes
            </p>
            <p className="mt-1 text-sm font-semibold text-[#91A99E]">
              Le résultat du jour et le cumul des étapes sont séparés.
            </p>
          </div>
          <div className="flex rounded-xl border border-white/15 bg-white/[0.055] p-1">
            <ClassificationViewButton
              active={resolvedView === "stage"}
              onClick={() => setClassificationView("stage")}
            >
              Résultat de l’étape
            </ClassificationViewButton>
            <ClassificationViewButton
              active={resolvedView === "general"}
              onClick={() => setClassificationView("general")}
            >
              Classement général
            </ClassificationViewButton>
          </div>
        </div>
      ) : null}

      {resolvedView === "stage" ? (
        <div className="overflow-hidden rounded-2xl border border-white/10">
        <table className="w-full border-collapse text-left">
          <thead className="bg-white/[0.06] text-[10px] font-black uppercase tracking-widest text-[#809D90]">
            <tr>
              <th className="px-4 py-3">Rang</th>
              <th className="px-4 py-3">Coureur</th>
              <th className="hidden px-4 py-3 md:table-cell">Équipe</th>
              <th className="px-4 py-3 text-right">Temps / écart</th>
              <th className="hidden px-4 py-3 text-right sm:table-cell">Énergie</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {simulation.results.map((result, index) => {
              const rider = riderById.get(result.riderId)!;
              const abandoned = result.status === "did_not_finish";
              const outsideTimeLimit =
                result.status === "outside_time_limit";
              const previousResult = simulation.results[index - 1];
              const hasSameTimeAsPrevious =
                result.status === "finished" &&
                previousResult?.status === "finished" &&
                result.elapsedTimeSeconds === previousResult.elapsedTimeSeconds;
              return (
                <tr key={result.riderId} className={`${
                    abandoned
                      ? "bg-[#EF5B65]/[0.07]"
                      : outsideTimeLimit
                        ? "bg-[#F2C94C]/[0.07]"
                        : "bg-white/[0.025]"
                  } text-sm font-semibold`}>
                  <td className={`px-4 py-3 font-black ${
                      abandoned
                        ? "text-[#FF9EA6]"
                        : "text-[#F2C94C]"
                    }`}>
                    {outsideTimeLimit ? "HT" : result.rank ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <RaceRiderConditionTrigger rider={rider} className="flex items-center gap-2 text-left hover:underline">
                      <span
                        className="h-3 w-3 rounded-full border"
                        style={{ backgroundColor: rider.teamPrimaryColor, borderColor: rider.teamSecondaryColor }}
                      />
                      {rider.name}
                    </RaceRiderConditionTrigger>
                  </td>
                  <td className="hidden px-4 py-3 text-[#94ADA2] md:table-cell">{rider.teamName}</td>
                  <td className="px-4 py-3 text-right font-black">
                    {abandoned
                      ? result.abandonment?.reason === "tour_wear" ? "Abandon sur usure" : "Abandon"
                      : outsideTimeLimit
                        ? "Hors délais"
                      : result.rank === 1
                      ? formatTime(winnerTime)
                      : hasSameTimeAsPrevious
                        ? "MT"
                        : `+${formatGap(result.gapToWinnerSeconds)}`}
                  </td>
                  <td className="hidden px-4 py-3 text-right text-[#94ADA2] sm:table-cell">
                    {outsideTimeLimit
                      ? "Éliminé"
                      : result.injury
                      ? `${result.injury.label} · ${result.injury.recoveryDays} j`
                      : `${Math.round(result.energyAfter)} %`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      ) : tourStandings ? (
        <GeneralClassificationTable
          standings={tourStandings}
          riderById={riderById}
        />
      ) : null}
      {tourStandings ? (
        <TourSecondaryStandings
          standings={tourStandings}
          riderById={riderById}
        />
      ) : null}
    </div>
  );
}

function ClassificationViewButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-9 rounded-lg px-3 text-[10px] font-black uppercase tracking-wide transition ${
        active
          ? "bg-[#F2C94C] text-[#17261E]"
          : "text-[#AFC6BB] hover:bg-white/10 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

type StandingsRider = Pick<
  RiderSimulationInput,
  "name" | "teamName" | "teamPrimaryColor" | "teamSecondaryColor"
>;

export function PreviousStageStandings({
  stageNumber,
  standings,
  riderById,
}: {
  stageNumber: number;
  standings: StageRaceStandings;
  riderById: ReadonlyMap<string, StandingsRider>;
}) {
  return (
    <section
      data-replay-previous-stage-standings
      className="border-t border-white/10 bg-[#0B2521] p-5 sm:p-8"
    >
      <div className="mb-5">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#72D4B7]">
            Situation avant cette étape
          </p>
          <h2 className="mt-2 text-xl font-black text-white sm:text-2xl">
            Classements après l’étape {stageNumber - 1}
          </h2>
          <p className="mt-2 text-sm font-semibold text-[#91A99E]">
            Dernier classement général et classements annexes disponibles avant le départ de l’étape {stageNumber}.
          </p>
        </div>
      </div>

      <GeneralClassificationTable
        standings={standings}
        riderById={riderById}
      />
      <TourSecondaryStandings
        standings={standings}
        riderById={riderById}
      />
    </section>
  );
}

function GeneralClassificationTable({
  standings,
  riderById,
}: {
  standings: StageRaceStandings;
  riderById: ReadonlyMap<string, StandingsRider>;
}) {
  const leaderTime = standings.general[0]?.elapsedTimeSeconds ?? 0;

  return (
    <div className="overflow-hidden rounded-2xl border border-[#F2C94C]/25">
      <table className="w-full border-collapse text-left">
        <thead className="bg-[#F2C94C]/10 text-[10px] font-black uppercase tracking-widest text-[#DCCF9B]">
          <tr>
            <th className="px-4 py-3">Gén.</th>
            <th className="px-4 py-3">Coureur</th>
            <th className="hidden px-4 py-3 md:table-cell">Équipe</th>
            <th className="px-4 py-3 text-right">Temps cumulé / écart</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/10">
          {standings.general.map((result, index) => {
            const rider = riderById.get(result.riderId);
            return (
              <tr key={result.riderId} className="bg-white/[0.025] text-sm font-semibold">
                <td className="px-4 py-3 font-black text-[#F2C94C]">
                  {index + 1}
                </td>
                <td className="px-4 py-3">
                  <span className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full border"
                      style={{
                        backgroundColor: rider?.teamPrimaryColor ?? "#315B3E",
                        borderColor: rider?.teamSecondaryColor ?? "#72D4B7",
                      }}
                    />
                    {rider?.name ?? result.riderId}
                  </span>
                </td>
                <td className="hidden px-4 py-3 text-[#94ADA2] md:table-cell">
                  {rider?.teamName ?? "Équipe"}
                </td>
                <td className="px-4 py-3 text-right font-black">
                  {index === 0
                    ? formatTime(result.elapsedTimeSeconds)
                    : `+${formatGap(result.elapsedTimeSeconds - leaderTime)}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TourSecondaryStandings({
  standings,
  riderById,
}: {
  standings: StageRaceStandings;
  riderById: ReadonlyMap<string, StandingsRider>;
}) {
  const youthLeaderTime = standings.youth[0]?.elapsedTimeSeconds ?? 0;
  const teamLeaderTime = standings.teams[0]?.elapsedTimeSeconds ?? 0;
  const cards = [
    {
      title: "Meilleur grimpeur",
      accent: "text-[#EF5B65]",
      rows: standings.mountain.slice(0, 5).map((row) => ({
        id: row.riderId,
        label: riderById.get(row.riderId)?.name ?? row.riderId,
        value: `${row.points} pts`,
      })),
    },
    {
      title: "Meilleur sprinteur",
      accent: "text-[#72D4B7]",
      rows: standings.sprint.slice(0, 5).map((row) => ({
        id: row.riderId,
        label: riderById.get(row.riderId)?.name ?? row.riderId,
        value: `${row.points} pts`,
      })),
    },
    {
      title: "Meilleur jeune · -25 ans",
      accent: "text-white",
      rows: standings.youth.slice(0, 5).map((row, index) => ({
        id: row.riderId,
        label: riderById.get(row.riderId)?.name ?? row.riderId,
        value:
          index === 0
            ? formatTime(row.elapsedTimeSeconds)
            : `+${formatGap(row.elapsedTimeSeconds - youthLeaderTime)}`,
      })),
    },
    {
      title: "Meilleure équipe · temps moyen",
      accent: "text-[#F2C94C]",
      rows: standings.teams.slice(0, 5).map((row, index) => ({
        id: row.teamId,
        label: row.teamName,
        value:
          index === 0
            ? formatTime(row.elapsedTimeSeconds)
            : `+${formatGap(row.elapsedTimeSeconds - teamLeaderTime)}`,
      })),
    },
  ];

  return (
    <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <article key={card.title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <h3 className={`text-xs font-black uppercase tracking-widest ${card.accent}`}>
            {card.title}
          </h3>
          <ol className="mt-4 space-y-2">
            {card.rows.length ? card.rows.map((row, index) => (
              <li key={row.id} className="flex items-center gap-2 text-xs font-semibold">
                <span className="w-4 font-black text-[#809D90]">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                <span className="font-black text-[#C1D3CA]">{row.value}</span>
              </li>
            )) : (
              <li className="text-xs font-semibold text-[#809D90]">Aucun point attribué.</li>
            )}
          </ol>
        </article>
      ))}
    </div>
  );
}

function ActiveRules() {
  const rules = [
    ["Résolution", "Un calcul par tronçon de 10 km, avec un dernier tronçon ajusté à la distance exacte."],
    ["Départ", "Le peloton démarre groupé ; les premières attaques et la formation de l’échappée deviennent visibles en course."],
    ["Aspiration", "Le coût énergétique diminue avec la taille du groupe ; une petite échappée paie davantage qu’un peloton."],
    ["Terrain", "PLA, MON, VAL, PAV et DES sont pondérées par le profil, la pente et le revêtement."],
    ["Énergie", "La forme constitue le capital initial ; END et RES déterminent la capacité à tenir le rythme et les efforts."],
    ["Tactique", "Les rôles orientent les attaques, la poursuite, les trains de sprint et les classements annexes."],
    ["Aléas", "Crevaisons, bordures et chutes individuelles ou massives peuvent isoler des coureurs et créer de nouveaux groupes."],
  ];

  return (
    <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-8 lg:grid-cols-3">
      {rules.map(([title, description], index) => (
        <article key={title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#72D4B7]/10 text-xs font-black text-[#72D4B7]">
            {index + 1}
          </span>
          <h3 className="mt-4 font-black">{title}</h3>
          <p className="mt-2 text-sm font-semibold leading-6 text-[#99B0A5]">{description}</p>
        </article>
      ))}
    </div>
  );
}

function terrainLabel(terrain: string) {
  if (terrain === "climb") return "montée";
  if (terrain === "descent") return "descente";
  return "plat";
}

function formatGap(seconds: number) {
  const rounded = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return minutes ? `${minutes}’${String(rest).padStart(2, "0")}”` : `${rest}”`;
}

function formatTime(seconds: number) {
  const rounded = Math.round(seconds);
  const hours = Math.floor(rounded / 3_600);
  const minutes = Math.floor((rounded % 3_600) / 60);
  const rest = rounded % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}’ ${String(rest).padStart(2, "0")}”`;
}

function formatDistance(distance: number) {
  return Number.isInteger(distance) ? String(distance) : distance.toFixed(1);
}
