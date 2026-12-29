"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { useFormStatus } from "react-dom";
import { useUnsavedManagementChanges } from "@/components/game/use-management-draft";
import { confirmManagementDraftNavigation } from "@/lib/game/management-navigation";

import { RaceEquipmentPlanner } from "@/components/game/race-equipment-planner";
import { RaceRoleGuide } from "@/components/game/race-role-guide";
import { RiderPersonalityBadge } from "@/components/game/rider-personality";
import { SprintTrainEditor } from "@/components/game/sprint-train-editor";
import { readSprintTrainOrder } from "@/lib/game/sprint-train";
import { RaceStageProfile } from "@/components/game/race-stage-profile";
import { formatRaceSegmentOption } from "@/lib/game/race-segment-label";
import type {
  RaceCalendarStage,
  RaceCompetitionType,
  RaceFormat,
} from "@/lib/game/race-calendar";
import {
  getRaceProfileLabel,
  RACE_CATEGORY_STYLE,
  RACE_STAGE_TYPE_LABELS,
} from "@/lib/game/race-calendar";
import type { RaceCategoryCode } from "@/lib/game/race-calendar";
import { getStageLiveState } from "@/lib/game/race-live";
import { formatTourWear } from "@/lib/game/race-rider-condition";
import {
  isRacePreparationStageAvailable,
  isRaceStagePreparationPending,
  isTimeTrialPreparationStage,
} from "@/lib/game/race-preparation";
import {
  compareRacePreparationEditionsByDate,
  compareRacePreparationNavigationEditionsByDate,
} from "@/lib/game/race-preparation-ordering";
import { resolveStageRaceRole } from "@/lib/game/stage-race-roles";
import { getRiderRatingColorClasses } from "@/lib/game/rider-rating-colors";
import {
  RIDER_RATING_AXES,
  type RiderRatingKey,
  type RiderRatings,
} from "@/lib/game/rider-profile";
import {
  isRaceLeaderRole,
  isRaceProtectedRiderRole,
  isRaceSprinterRole,
  RACE_ROLES,
  RACE_ROLE_LABELS,
  type RaceRole,
} from "@/lib/game/race-simulation";
import {
  MAX_RACE_ATTACK_ORDERS,
  RACE_ATTACK_CONDITIONS,
  RACE_ATTACK_CONDITION_LABELS,
  RACE_ATTACK_INTENSITIES,
  RACE_ATTACK_INTENSITY_LABELS,
  RACE_BREAKAWAY_POLICIES,
  RACE_BREAKAWAY_POLICY_LABELS,
  RACE_CHASE_POLICIES,
  RACE_CHASE_POLICY_LABELS,
  RACE_COLLECTIVE_POSTURES,
  RACE_COLLECTIVE_POSTURE_LABELS,
  RACE_STRATEGY_OBJECTIVES,
  RACE_STRATEGY_OBJECTIVE_LABELS,
  DEFAULT_RACE_TEAM_STRATEGY,
  type RaceAttackOrder,
  type RaceBreakawayPolicy,
  type RaceChasePolicy,
  type RaceCollectivePosture,
  type RaceStrategyObjective,
} from "@/lib/game/race-strategy";
import {
  RACE_TACTICAL_DOCTRINES_ENABLED,
  RACE_TACTICAL_DOCTRINE_CODES,
  RACE_TACTICAL_DOCTRINES,
  getRecommendedRaceTacticalDoctrineCodes,
  isRaceTacticalDoctrineEligible,
  isRaceTacticalDoctrineUnlocked,
  validateRaceTacticalAssignments,
  type RaceTacticalDoctrineCode,
} from "@/lib/game/race-tactics";
import {
  getRaceStageWeatherSeed,
  getRaceWeather,
} from "@/lib/game/race-weather";
import {
  getDefaultTeamTimeTrialRelayShares,
  TIME_TRIAL_EFFORT_DESCRIPTIONS,
  TIME_TRIAL_EFFORT_LABELS,
  TIME_TRIAL_EFFORT_MODES,
  type TimeTrialEffortMode,
  type TimeTrialRiderPlan,
} from "@/lib/game/time-trial-preparation";
import type { RaceEquipmentPlanningData } from "@/services/race-equipment-planning";
import type {
  RacePreparationEditionPlan,
  RacePreparationRider,
  RaceStagePreparationPlan,
} from "@/services/race-calendar";
import type { RaceTacticalPreparationPlan } from "@/services/race-tactics";

export type RacePreparationWorkspaceEdition = {
  id: string;
  slug: string;
  name: string;
  shortName: string | null;
  countryCode: string;
  categoryCode: RaceCategoryCode;
  categoryName: string;
  raceFormat: RaceFormat;
  competitionType: RaceCompetitionType;
  pendingWildcard: boolean;
  stages: RaceCalendarStage[];
  plan: RacePreparationEditionPlan;
  equipmentPlanning: RaceEquipmentPlanningData | null;
};

export type RacePreparationWorkspaceNavigationEdition = {
  id: string;
  slug: string;
  name: string;
  shortName: string | null;
  categoryCode: RaceCategoryCode;
  categoryName: string;
  pendingWildcard: boolean;
  startDepartureAt: string | null;
  endDepartureAt: string | null;
  startDayNumber: number | null;
  endDayNumber: number | null;
  pendingCount: number;
  scheduledStageCount: number;
};

type RacePreparationWorkspaceProps = {
  action: (formData: FormData) => Promise<void>;
  tacticalAction: (formData: FormData) => Promise<void>;
  timeTrialAction: (formData: FormData) => Promise<void>;
  editions: RacePreparationWorkspaceEdition[];
  navigationEditions?: RacePreparationWorkspaceNavigationEdition[];
  gameYear: number;
  tacticalCenterLevel: number;
  tacticalBriefingsByStageId: Record<string, RaceTacticalPreparationPlan>;
  tacticalError: boolean;
  nowIso: string;
  initialSlug?: string;
  initialStageNumber?: number;
  equipmentError: boolean;
  equipmentSaveStatus?: string;
  savedEquipmentStageId?: string;
  mode?: "team" | "federation";
  federationCountryCode?: string;
  readOnly?: boolean;
};

const RACE_PREPARATION_RATING_ORDER: RiderRatingKey[] = [
  "mountain",
  "hills",
  "flat",
  "timeTrial",
  "cobbles",
  "sprint",
  "acceleration",
  "downhill",
  "endurance",
  "resistance",
  "recovery",
  "breakaway",
  "prologue",
];
const RACE_PREPARATION_RATING_AXES = RACE_PREPARATION_RATING_ORDER.map((key) =>
  RIDER_RATING_AXES.find((axis) => axis.key === key)!,
);

const RACE_MENU_DATE_FORMATTER = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Paris",
});

export function RacePreparationWorkspace({
  action,
  tacticalAction,
  timeTrialAction,
  editions,
  navigationEditions,
  gameYear,
  tacticalCenterLevel,
  tacticalBriefingsByStageId,
  tacticalError,
  nowIso,
  initialSlug,
  initialStageNumber,
  equipmentError,
  equipmentSaveStatus,
  savedEquipmentStageId,
  mode = "team",
  federationCountryCode,
  readOnly = false,
}: RacePreparationWorkspaceProps) {
  const isFederationMode = mode === "federation";
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const orderedEditions = useMemo(
    () => [...editions].sort(compareRacePreparationEditionsByDate),
    [editions],
  );
  const firstEditableEdition = orderedEditions.find((edition) =>
    edition.stages.some(
      (stage) => getStageLiveState(stage, now).status === "scheduled",
    ),
  );
  const initialEdition =
    orderedEditions.find((edition) => edition.slug === initialSlug) ??
    firstEditableEdition ??
    orderedEditions[0];
  const [selectedEditionId, setSelectedEditionId] = useState(
    initialEdition?.id ?? "",
  );
  const selectedEdition =
    orderedEditions.find((edition) => edition.id === selectedEditionId) ??
    orderedEditions[0];
  const menuEditions = useMemo(
    () => {
      const entries = navigationEditions ??
      orderedEditions.map((edition) => {
        const orderedStages = [...edition.stages].sort(
          (first, second) =>
            first.dayNumber - second.dayNumber ||
            first.stageNumber - second.stageNumber,
        );
        const scheduledStages = orderedStages.filter(
          (stage) => getStageLiveState(stage, now).status === "scheduled",
        );

        return {
          id: edition.id,
          slug: edition.slug,
          name: edition.name,
          shortName: edition.shortName,
          categoryCode: edition.categoryCode,
          categoryName: edition.categoryName,
          pendingWildcard: edition.pendingWildcard,
          startDepartureAt: orderedStages[0]?.departureAt ?? null,
          endDepartureAt: orderedStages.at(-1)?.departureAt ?? null,
          startDayNumber: orderedStages[0]?.dayNumber ?? null,
          endDayNumber: orderedStages.at(-1)?.dayNumber ?? null,
          pendingCount: scheduledStages.filter((stage) =>
            isRaceStagePreparationPending({
              edition,
              stage,
              plan: resolveStagePreparationPlan(edition.plan, stage.id),
              scheduled: true,
              allowInternational: isFederationMode,
            }),
          ).length,
          scheduledStageCount: scheduledStages.length,
        };
      });
      return [...entries].sort(compareRacePreparationNavigationEditionsByDate);
    },
    [isFederationMode, navigationEditions, now, orderedEditions],
  );

  if (!selectedEdition) return null;

  const orderedStages = [...selectedEdition.stages].sort(
    (first, second) => first.stageNumber - second.stageNumber,
  );
  const nextPendingStageId = orderedStages.find((stage) =>
    isRaceStagePreparationPending({
      edition: selectedEdition,
      stage,
      plan: resolveStagePreparationPlan(selectedEdition.plan, stage.id),
      scheduled: getStageLiveState(stage, now).status === "scheduled",
      allowInternational: isFederationMode,
    }),
  )?.id;
  const nextEditableStageId =
    nextPendingStageId ??
    orderedStages.find(
      (stage) => getStageLiveState(stage, now).status === "scheduled",
    )?.id;
  const requestedStageId = selectedEdition.slug === initialSlug
    ? orderedStages.find((stage) => stage.stageNumber === initialStageNumber)?.id
    : undefined;
  const initiallyOpenedStageId = requestedStageId ?? nextEditableStageId;
  const ridersWithTourWear = selectedEdition.plan.riders.flatMap(
    ({ riderId, firstName, lastName, tourWear }) =>
      tourWear ? [{ riderId, firstName, lastName, tourWear }] : [],
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="self-start rounded-3xl border border-[#315B3E]/15 bg-white p-4 shadow-[0_18px_45px_rgba(19,60,46,0.1)] xl:sticky xl:top-5">
        <p className="px-2 text-[10px] font-black uppercase tracking-[0.18em] text-[#397A67]">
          {isFederationMode ? "Sélections engagées" : "Courses engagées"}
        </p>
        <div className="mt-3 space-y-2" role="list">
          {menuEditions.map((edition) => {
            const isSelected = edition.id === selectedEdition.id;
            const categoryStyle = RACE_CATEGORY_STYLE[edition.categoryCode];
            const dateRange = formatRaceMenuDateRange(edition);
            const className = `block w-full rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278B70] ${
              isSelected
                ? "border-[#278B70] bg-[#EAF5F0] text-[#0B302B]"
                : "border-[#315B3E]/12 bg-[#F8FBF9] text-[#315B3E] hover:border-[#278B70]/45"
            }`;
            const content = (
              <>
                <span className="block text-sm font-black">
                  {edition.shortName ?? edition.name}
                </span>
                {edition.pendingWildcard ? (
                  <span className="mt-1 block text-[10px] font-black uppercase tracking-wide text-[#9A6D13]">
                    WildCard en attente
                  </span>
                ) : null}
                <span className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-black tabular-nums text-[#315B3E]">
                    {dateRange}
                  </span>
                  <span
                    className="rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wide"
                    style={{
                      backgroundColor: categoryStyle.background,
                      borderColor: categoryStyle.border,
                      color: categoryStyle.foreground,
                    }}
                  >
                    {edition.categoryName}
                  </span>
                </span>
                <span className="mt-1 block text-[10px] font-bold uppercase tracking-wide text-[#66877C]">
                  {edition.pendingCount > 0
                    ? `${edition.pendingCount} étape${edition.pendingCount > 1 ? "s" : ""} à préparer`
                    : edition.scheduledStageCount > 0
                      ? "Toutes les étapes sont préparées"
                      : "Plan verrouillé"}
                </span>
              </>
            );

            return navigationEditions ? (
              <a
                key={edition.id}
                href={`/jeu/preparation-course?course=${encodeURIComponent(edition.slug)}`}
                aria-current={isSelected ? "page" : undefined}
                className={className}
              >
                {content}
              </a>
            ) : (
              <button
                key={edition.id}
                type="button"
                onClick={() => { if (confirmManagementDraftNavigation(`/jeu/preparation-course?course=${edition.slug}`)) setSelectedEditionId(edition.id); }}
                className={className}
              >
                {content}
              </button>
            );
          })}
        </div>
      </aside>

      <section className="min-w-0">
        <header className="overflow-hidden rounded-3xl bg-[linear-gradient(135deg,#071A17,#176951)] px-6 py-7 text-white shadow-[0_22px_55px_rgba(7,26,23,0.18)] sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#9BE0BC]">
                {selectedEdition.raceFormat === "stage_race"
                  ? "Plan du tour"
                  : "Plan de la course"}
              </p>
              <h2 className="mt-2 text-2xl font-black">
                {selectedEdition.name}
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[#D6DFD2]">
                {isFederationMode
                  ? "Le président fixe les rôles et les consignes de la sélection. L’équipement national choisi pour la saison reste imposé à tous les convoqués."
                  : "Les consignes sont figées au départ de chaque étape et intégrées à son unique simulation officielle."}
              </p>
              {selectedEdition.pendingWildcard ? (
                <p className="mt-3 max-w-3xl text-xs font-bold leading-5 text-[#F7DA72]">
                  WildCard en attente : vous pouvez préparer la course dès
                  maintenant. Les plans seront annulés si l’invitation est refusée.
                </p>
              ) : null}
            </div>
            <span
              className={`fi fi-${selectedEdition.countryCode.toLowerCase()} rounded-sm text-3xl shadow`}
            />
          </div>
        </header>

        {selectedEdition.raceFormat === "stage_race" && ridersWithTourWear.length > 0 ? (
          <section aria-label="Usure du tour" className="mt-5 rounded-2xl border border-[#315B3E]/15 bg-white p-4 sm:p-5">
            <h3 className="text-sm font-black text-[#183F37]">Usure du tour</h3>
            <p className="mt-1 text-xs font-semibold text-[#526F63]">
              Usure à la dernière arrivée, avant récupération. Les gros efforts l’augmentent. Un coureur usé attaque moins et tient moins bien le rythme.
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
              {ridersWithTourWear.map((rider) => (
                <li key={rider.riderId} className="flex items-center justify-between gap-2 rounded-xl bg-[#F8FBF9] px-3 py-2 text-xs">
                  <span className="min-w-0 break-words font-bold text-[#183F37]">
                    {rider.firstName} {rider.lastName}
                  </span>
                  <span className={`shrink-0 whitespace-nowrap font-black tabular-nums ${rider.tourWear.value >= 80 ? "text-[#A62B3D]" : "text-[#48665F]"}`}>
                    {formatTourWear(rider.tourWear)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-5 space-y-4">
          {orderedStages.map((stage) => {
            const strategy = resolveStagePreparationPlan(
              selectedEdition.plan,
              stage.id,
            );

            return (
              <StagePreparationForm
                key={`${selectedEdition.id}:${stage.id}`}
                action={action}
                tacticalAction={tacticalAction}
                timeTrialAction={timeTrialAction}
                edition={selectedEdition}
                stage={stage}
                riders={selectedEdition.plan.riders}
                strategy={strategy}
                gameYear={gameYear}
                tacticalCenterLevel={tacticalCenterLevel}
                tacticalBriefing={tacticalBriefingsByStageId[stage.id]}
                tacticalError={tacticalError}
                now={now}
                equipmentPlanning={selectedEdition.equipmentPlanning}
                equipmentError={equipmentError}
                equipmentSaveStatus={
                  savedEquipmentStageId === stage.id
                    ? (equipmentSaveStatus ?? null)
                    : null
                }
                initiallyOpen={
                  stage.id === initiallyOpenedStageId ||
                  (!initiallyOpenedStageId && stage.id === orderedStages[0]?.id)
                }
                mode={mode}
                federationCountryCode={federationCountryCode}
                readOnly={readOnly}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
}

function StagePreparationForm({
  action,
  tacticalAction,
  timeTrialAction,
  edition,
  stage,
  riders,
  strategy,
  gameYear,
  tacticalCenterLevel,
  tacticalBriefing,
  tacticalError,
  now,
  equipmentPlanning,
  equipmentError,
  equipmentSaveStatus,
  initiallyOpen,
  mode,
  federationCountryCode,
  readOnly,
}: {
  action: (formData: FormData) => Promise<void>;
  tacticalAction: (formData: FormData) => Promise<void>;
  timeTrialAction: (formData: FormData) => Promise<void>;
  edition: RacePreparationWorkspaceEdition;
  stage: RaceCalendarStage;
  riders: RacePreparationRider[];
  strategy: RaceStagePreparationPlan;
  gameYear: number;
  tacticalCenterLevel: number;
  tacticalBriefing: RaceTacticalPreparationPlan | undefined;
  tacticalError: boolean;
  now: Date;
  equipmentPlanning: RaceEquipmentPlanningData | null;
  equipmentError: boolean;
  equipmentSaveStatus: string | null;
  initiallyOpen: boolean;
  mode: "team" | "federation";
  federationCountryCode?: string;
  readOnly: boolean;
}) {
  const lockedTourLeaderRiderId =
    edition.raceFormat === "stage_race"
      ? (riders.find((rider) => rider.generalRole === "leader")?.riderId ??
        null)
      : null;
  const initialRoles = useMemo<Record<string, RaceRole>>(() =>
    Object.fromEntries(
      riders.map((rider) => [
        rider.riderId,
        resolveStageRaceRole({
          riderId: rider.riderId,
          generalRole: rider.generalRole,
          roleOverrides: rider.stageRoles[stage.id]
            ? { [rider.riderId]: rider.stageRoles[stage.id] }
            : undefined,
          lockedLeaderRiderId: lockedTourLeaderRiderId,
        }),
      ]),
    ), [riders, stage.id, lockedTourLeaderRiderId],
  );
  const [roles, setRoles] = useState<Record<string, RaceRole>>(() => initialRoles);
  const [sprintTrainOrder, setSprintTrainOrder] = useState<string[]>(() => readSprintTrainOrder(strategy.sprintTrainOrder));
  const [objective, setObjective] = useState<RaceStrategyObjective>(
    strategy.objective,
  );
  const [collectivePosture, setCollectivePosture] =
    useState<RaceCollectivePosture>(strategy.collectivePosture);
  const [breakawayPolicy, setBreakawayPolicy] = useState<RaceBreakawayPolicy>(
    strategy.breakawayPolicy,
  );
  const [chasePolicy, setChasePolicy] = useState<RaceChasePolicy>(
    strategy.chasePolicy,
  );
  const [missions, setMissions] = useState({
    lieutenantRiderId:
      strategy.lieutenantRiderId ?? strategy.protectorRiderId ?? "",
    dangerPacerRiderId: strategy.dangerPacerRiderId ?? "",
    breakawayRiderId: strategy.breakawayRiderId ?? "",
  });
  const [attackOrders, setAttackOrders] = useState<RaceAttackOrder[]>(
    strategy.attackOrders.slice(0, MAX_RACE_ATTACK_ORDERS),
  );
  const [hasBeenOpened, setHasBeenOpened] = useState(initiallyOpen);
  const initializeDetailsElement = useInitialDetailsOpen(initiallyOpen);
  const handleToggle = (open: boolean) => {
    if (open) setHasBeenOpened(true);
  };
  const liveState = getStageLiveState(stage, now);
  const isTimeTrial = isTimeTrialPreparationStage(stage);
  const isPreparationAvailable = isRacePreparationStageAvailable({
    edition,
    stage,
    allowInternational: mode === "federation",
  });
  const isEditable =
    !readOnly &&
    liveState.status === "scheduled" &&
    !isTimeTrial &&
    isPreparationAvailable;
  const hasUniqueRoles =
    // Le rôle combiné protège le sprinteur sans occuper la place du leader.
    Object.values(roles).filter((role) => role === "leader").length <= 1 &&
    Object.values(roles).filter(isRaceProtectedRiderRole).length <= 1 &&
    Object.values(roles).filter(isRaceSprinterRole).length <= 1;
  const assignedMissionIds = Object.values(missions).filter(Boolean);
  const unavailableMissionIds = [
    ...assignedMissionIds,
    ...riders
      .filter((rider) => {
        const role = roles[rider.riderId];
        return (
          isRaceLeaderRole(role) ||
          isRaceSprinterRole(role) ||
          isRaceProtectedRiderRole(role)
        );
      })
      .map((rider) => rider.riderId),
  ];
  const hasUniqueMissions =
    new Set(assignedMissionIds).size === assignedMissionIds.length;
  const missionsUseTeammates = assignedMissionIds.every(
    (riderId) => {
      const role = roles[riderId];
      return role ? !isRaceLeaderRole(role) && !isRaceSprinterRole(role) : true;
    },
  );
  const attacksAreValid = attackOrders.every(
    (order) =>
      riders.some((rider) => rider.riderId === order.riderId) &&
      stage.segments.some(
        (segment) => segment.segmentNumber === order.segmentNumber,
      ),
  );
  const isValid =
    hasUniqueRoles &&
    hasUniqueMissions &&
    missionsUseTeammates &&
    attacksAreValid;
  const hasUnsavedChanges = JSON.stringify({ roles, objective, collectivePosture, breakawayPolicy, chasePolicy, missions, attackOrders, sprintTrainOrder }) !== JSON.stringify({
    roles: initialRoles, objective: strategy.objective, collectivePosture: strategy.collectivePosture,
    breakawayPolicy: strategy.breakawayPolicy, chasePolicy: strategy.chasePolicy,
    missions: { lieutenantRiderId: strategy.lieutenantRiderId ?? strategy.protectorRiderId ?? "", dangerPacerRiderId: strategy.dangerPacerRiderId ?? "", breakawayRiderId: strategy.breakawayRiderId ?? "" },
    attackOrders: strategy.attackOrders.slice(0, MAX_RACE_ATTACK_ORDERS),
    sprintTrainOrder: readSprintTrainOrder(strategy.sprintTrainOrder),
  });
  useUnsavedManagementChanges(isEditable && hasUnsavedChanges);

  if (isTimeTrial) {
    return (
      <TimeTrialPreparationForm
        initialRoles={initialRoles}
        action={timeTrialAction}
        edition={edition}
        stage={stage}
        riders={riders}
        strategy={strategy}
        now={now}
        equipmentPlanning={equipmentPlanning}
        equipmentError={equipmentError}
        equipmentSaveStatus={equipmentSaveStatus}
        initiallyOpen={initiallyOpen}
        renderContent={hasBeenOpened}
        onToggle={handleToggle}
        showEquipment={mode === "team"}
        federationCountryCode={federationCountryCode}
        readOnly={readOnly}
        roles={roles}
        setRoles={setRoles}
        lockedTourLeaderRiderId={lockedTourLeaderRiderId}
      />
    );
  }

  if (!isPreparationAvailable) return null;

  return (
    <details
      ref={initializeDetailsElement}
      id={`etape-${stage.id}`}
      onToggle={(event) => handleToggle(event.currentTarget.open)}
      className="scroll-mt-5 overflow-hidden rounded-3xl border border-[#315B3E]/15 bg-white shadow-[0_18px_45px_rgba(19,60,46,0.1)]"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-7">
        <span className="min-w-0">
          <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-[#397A67]">
            {edition.raceFormat === "stage_race"
              ? `Étape ${stage.stageNumber}`
              : "Course"}
          </span>
          <span className="mt-1 block truncate text-lg font-black text-[#0B302B]">
            {stage.name}
          </span>
          <span className="mt-1 block text-xs font-semibold text-[#66877C]">
            {RACE_STAGE_TYPE_LABELS[stage.stageType]} · {stage.distanceKm} km ·{" "}
            {getRaceProfileLabel(stage)} · {formatStageDeparture(stage.departureAt)}
          </span>
        </span>
        <span
          className={`rounded-full px-3 py-1.5 text-[10px] font-black uppercase tracking-wide ${
            isEditable
              ? strategy.updatedAt
                ? "bg-[#F2C94C]/20 text-[#7B6110]"
                : "bg-[#278B70]/12 text-[#176951]"
              : "bg-[#315B3E]/10 text-[#66877C]"
          }`}
        >
          {isEditable
            ? hasUnsavedChanges ? "Modifications non enregistrées" : strategy.updatedAt
              ? "Plan enregistré"
              : "À préparer"
            : liveState.status === "live"
              ? "En cours · verrouillé"
              : "Verrouillé"}
        </span>
      </summary>

      {hasBeenOpened ? (
        <>
          <StageProfileOverview stage={stage} />

      <div className="border-t border-[#315B3E]/12 bg-[#F8FBF9] px-5 py-3 sm:px-7">
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#397A67]">
          Préparatifs sportifs
        </p>
      </div>

      <form action={action}>
        {federationCountryCode ? (
          <input type="hidden" name="countryCode" value={federationCountryCode} />
        ) : null}
        <input type="hidden" name="editionId" value={edition.id} />
        <input type="hidden" name="stageId" value={stage.id} />
        <input type="hidden" name="stageNumber" value={stage.stageNumber} />
        <input type="hidden" name="slug" value={edition.slug} />
        <input
          type="hidden"
          name="attackOrders"
          value={JSON.stringify(attackOrders)}
        />

        <div className="grid gap-7 p-5 sm:p-7 2xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.85fr)]">
          <div>
            <SectionTitle
              eyebrow="Hiérarchie"
              title="Rôles en course"
              description={
                lockedTourLeaderRiderId
                  ? "Le leader annoncé à l’inscription reste leader pendant tout le tour. Les autres rôles peuvent évoluer jusqu’au départ de l’étape."
                  : "Le rôle de l’inscription reste le défaut ; l’étape peut le remplacer jusqu’à son départ."
              }
            />
            <RaceRoleGuide tone="light" />
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {riders.map((rider) => {
                const role = roles[rider.riderId] ?? rider.generalRole;
                const isLockedTourLeader =
                  rider.riderId === lockedTourLeaderRiderId;
                return (
                  <label
                    key={rider.riderId}
                    className="rounded-2xl border border-[#315B3E]/12 bg-[#F8FBF9] px-3 py-3"
                  >
                    <span className="block truncate text-xs font-black text-[#0B302B]">
                      {rider.firstName} {rider.lastName}
                    </span>
                    <span className="mt-0.5 block text-[9px] font-bold uppercase tracking-wide text-[#789487]">
                      Général · {RACE_ROLE_LABELS[rider.generalRole]}
                    </span>
                    {rider.personalityKey ? (
                      <span className="mt-1.5 block text-[#42675E]">
                        <RiderPersonalityBadge personality={rider.personalityKey} compact showDescription />
                      </span>
                    ) : null}
                    {isLockedTourLeader ? (
                      <span className="mt-1 inline-flex rounded-full bg-[#278B70]/12 px-2 py-1 text-[9px] font-black uppercase tracking-wide text-[#176951]">
                        Leader du tour · verrouillé
                      </span>
                    ) : null}
                    <RiderRatingsGrid ratings={rider.ratings} />
                    {isLockedTourLeader ? (
                      <input
                        type="hidden"
                        name="stageRoles"
                        value={`${rider.riderId}:leader`}
                      />
                    ) : null}
                    <select
                      name="stageRoles"
                      value={`${rider.riderId}:${role}`}
                      disabled={!isEditable || isLockedTourLeader}
                      onChange={(event) => {
                        const nextRole = event.target.value
                          .split(":")
                          .at(-1) as RaceRole;
                        setRoles((current) => ({
                          ...current,
                          [rider.riderId]: nextRole,
                        }));
                      }}
                      className="mt-3 min-h-10 w-full rounded-xl border border-[#315B3E]/18 bg-white px-2 text-xs font-bold text-[#0B302B] outline-none focus:border-[#278B70] disabled:bg-[#EDF2EF] disabled:text-[#66877C]"
                    >
                      {RACE_ROLES.map((candidateRole) => {
                        const isTaken = riders.some((candidate) => {
                          if (candidate.riderId === rider.riderId) return false;
                          const selectedRole = roles[candidate.riderId];
                          if (!selectedRole) return false;
                          if (candidateRole === "leader") {
                            return selectedRole === "leader";
                          }
                          if (candidateRole === "protected_rider") {
                            return selectedRole === "protected_rider";
                          }
                          return (
                            isRaceSprinterRole(candidateRole) &&
                            isRaceSprinterRole(selectedRole)
                          );
                        });
                        const isReservedTourLeaderRole =
                          candidateRole === "leader" &&
                          Boolean(lockedTourLeaderRiderId) &&
                          !isLockedTourLeader;
                        return (
                          <option
                            key={candidateRole}
                            value={`${rider.riderId}:${candidateRole}`}
                            disabled={isTaken || isReservedTourLeaderRole}
                          >
                            {RACE_ROLE_LABELS[candidateRole]}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <SectionTitle
              eyebrow="Scénario"
              title="Plan collectif"
              description="Ces choix modulent les décisions du moteur ; ils ne garantissent jamais un résultat."
            />
            <div className="mt-4 grid gap-3 sm:grid-cols-2 2xl:grid-cols-1">
              <StrategySelect
                name="objective"
                label="Objectif prioritaire"
                value={objective}
                disabled={!isEditable}
                onChange={(value) =>
                  setObjective(value as RaceStrategyObjective)
                }
                options={RACE_STRATEGY_OBJECTIVES.map((value) => ({
                  value,
                  label: RACE_STRATEGY_OBJECTIVE_LABELS[value],
                }))}
              />
              <StrategySelect
                name="collectivePosture"
                label="Attitude collective"
                value={collectivePosture}
                disabled={!isEditable}
                onChange={(value) =>
                  setCollectivePosture(value as RaceCollectivePosture)
                }
                options={RACE_COLLECTIVE_POSTURES.map((value) => ({
                  value,
                  label: RACE_COLLECTIVE_POSTURE_LABELS[value],
                }))}
              />
              <StrategySelect
                name="breakawayPolicy"
                label="Politique d’échappée"
                value={breakawayPolicy}
                disabled={!isEditable}
                onChange={(value) =>
                  setBreakawayPolicy(value as RaceBreakawayPolicy)
                }
                options={RACE_BREAKAWAY_POLICIES.map((value) => ({
                  value,
                  label: RACE_BREAKAWAY_POLICY_LABELS[value],
                }))}
              />
              <StrategySelect
                name="chasePolicy"
                label="Politique de poursuite"
                value={chasePolicy}
                disabled={!isEditable}
                onChange={(value) => setChasePolicy(value as RaceChasePolicy)}
                options={RACE_CHASE_POLICIES.map((value) => ({
                  value,
                  label: RACE_CHASE_POLICY_LABELS[value],
                }))}
              />
            </div>
          </div>
        </div>

        <SprintTrainEditor riders={riders} roles={roles} order={sprintTrainOrder}
          onChange={setSprintTrainOrder} disabled={!isEditable} />

        <div className="border-t border-[#315B3E]/10 bg-[#F4F8F6] p-5 sm:p-7">
          <SectionTitle
            eyebrow="Missions"
            title="Responsabilités individuelles"
            description="Une mission par équipier : le lieutenant protège le leader, le rouleur mène la poursuite et le candidat vise l’échappée."
          />
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <MissionSelect
              name="lieutenantRiderId"
              label="Lieutenant de course"
              hint="Protège le leader et l’accompagne dans les moments décisifs."
              value={missions.lieutenantRiderId}
              riders={riders}
              unavailableIds={unavailableMissionIds}
              disabled={!isEditable}
              onChange={(value) =>
                setMissions((current) => ({
                  ...current,
                  lieutenantRiderId: value,
                }))
              }
            />
            <MissionSelect
              name="dangerPacerRiderId"
              label="Rouleur en cas de danger"
              value={missions.dangerPacerRiderId}
              riders={riders}
              unavailableIds={unavailableMissionIds}
              disabled={!isEditable}
              onChange={(value) =>
                setMissions((current) => ({
                  ...current,
                  dangerPacerRiderId: value,
                }))
              }
            />
            <MissionSelect
              name="breakawayRiderId"
              label="Candidat à l’échappée"
              value={missions.breakawayRiderId}
              riders={riders}
              unavailableIds={unavailableMissionIds}
              disabled={!isEditable}
              onChange={(value) =>
                setMissions((current) => ({
                  ...current,
                  breakawayRiderId: value,
                }))
              }
            />
          </div>
        </div>

        <div className="border-t border-[#315B3E]/10 p-5 sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionTitle
              eyebrow="Offensive"
              title="Attaques préparées"
              description={`Choisissez le coureur, le tronçon et la condition de déclenchement — ${MAX_RACE_ATTACK_ORDERS} ordres maximum.`}
            />
            {isEditable && attackOrders.length < MAX_RACE_ATTACK_ORDERS ? (
              <button
                type="button"
                onClick={() => {
                  const rider = riders[0];
                  const segment = stage.segments[0];
                  if (!rider || !segment) return;
                  setAttackOrders((current) => [
                    ...current,
                    {
                      riderId: rider.riderId,
                      segmentNumber: segment.segmentNumber,
                      intensity: "measured",
                      condition: "always",
                    },
                  ]);
                }}
                className="rounded-full border border-[#278B70]/35 bg-[#278B70]/10 px-4 py-2 text-xs font-black text-[#176951] transition hover:bg-[#278B70] hover:text-white"
              >
                + Préparer une attaque
              </button>
            ) : null}
          </div>

          {attackOrders.length > 0 ? (
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {attackOrders.map((order, index) => (
                <div
                  key={`${index}:${order.riderId}:${order.segmentNumber}`}
                  className="rounded-2xl border border-[#F2C94C]/45 bg-[#FFF9E8] p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-black uppercase tracking-wide text-[#6F5812]">
                      Ordre {index + 1}
                    </p>
                    {isEditable ? (
                      <button
                        type="button"
                        onClick={() =>
                          setAttackOrders((current) =>
                            current.filter(
                              (_, candidateIndex) => candidateIndex !== index,
                            ),
                          )
                        }
                        className="text-[10px] font-black uppercase text-[#9B4A35] hover:underline"
                      >
                        Retirer
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <AttackSelect
                      label="Coureur"
                      value={order.riderId}
                      disabled={!isEditable}
                      onChange={(value) =>
                        updateAttackOrder(setAttackOrders, index, {
                          riderId: value,
                        })
                      }
                      options={riders.map((rider) => ({
                        value: rider.riderId,
                        label: `${rider.firstName} ${rider.lastName}`,
                      }))}
                    />
                    <AttackSelect
                      label="Tronçon"
                      value={String(order.segmentNumber)}
                      disabled={!isEditable}
                      onChange={(value) =>
                        updateAttackOrder(setAttackOrders, index, {
                          segmentNumber: Number(value),
                        })
                      }
                      options={stage.segments.map((segment) => ({
                        value: String(segment.segmentNumber),
                        label: formatRaceSegmentOption(segment),
                      }))}
                    />
                    <AttackSelect
                      label="Intensité"
                      value={order.intensity}
                      disabled={!isEditable}
                      onChange={(value) =>
                        updateAttackOrder(setAttackOrders, index, {
                          intensity: value as RaceAttackOrder["intensity"],
                        })
                      }
                      options={RACE_ATTACK_INTENSITIES.map((value) => ({
                        value,
                        label: RACE_ATTACK_INTENSITY_LABELS[value],
                      }))}
                    />
                    <AttackSelect
                      label="Condition"
                      value={order.condition}
                      disabled={!isEditable}
                      onChange={(value) =>
                        updateAttackOrder(setAttackOrders, index, {
                          condition: value as RaceAttackOrder["condition"],
                        })
                      }
                      options={RACE_ATTACK_CONDITIONS.map((value) => ({
                        value,
                        label: RACE_ATTACK_CONDITION_LABELS[value],
                      }))}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-2xl border border-dashed border-[#315B3E]/20 bg-[#F8FBF9] px-4 py-5 text-sm font-semibold text-[#66877C]">
              Aucun ordre offensif : le coureur garde son initiative selon le
              déroulement de la course.
            </p>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#315B3E]/10 bg-[#0B302B] px-5 py-4 text-white sm:px-7">
          <p className="max-w-2xl text-xs font-semibold leading-5 text-[#BFD1C6]">
            {isEditable
              ? "L’enregistrement remplace le plan de cette étape. Les autres étapes restent indépendantes."
              : "Le départ est passé : ce plan reste consultable et ne peut plus être modifié."}
          </p>
          {isEditable ? <SavePreparationButton disabled={!isValid} /> : null}
        </footer>
      </form>

      {RACE_TACTICAL_DOCTRINES_ENABLED ? (
        <TacticalBriefingSection
          action={tacticalAction}
          edition={edition}
          stage={stage}
          riders={riders}
          briefing={tacticalBriefing}
          gameYear={gameYear}
          centerLevel={tacticalCenterLevel}
          isEditable={isEditable}
          hasError={tacticalError}
        />
      ) : null}

          {mode === "team" ? (
            <StageEquipmentSection
              edition={edition}
              stage={stage}
              riders={riders}
              planning={equipmentPlanning}
              hasError={equipmentError}
              saveStatus={equipmentSaveStatus}
            />
          ) : null}
        </>
      ) : null}
    </details>
  );
}

function TacticalBriefingSection({
  action,
  edition,
  stage,
  riders,
  briefing,
  gameYear,
  centerLevel,
  isEditable,
  hasError,
}: {
  action: (formData: FormData) => Promise<void>;
  edition: RacePreparationWorkspaceEdition;
  stage: RaceCalendarStage;
  riders: RacePreparationRider[];
  briefing: RaceTacticalPreparationPlan | undefined;
  gameYear: number;
  centerLevel: number;
  isEditable: boolean;
  hasError: boolean;
}) {
  const weather = useMemo(
    () =>
      getRaceWeather(
        getRaceStageWeatherSeed({
          seasonGameYear: gameYear,
          raceEditionId: edition.id,
          stageId: stage.id,
        }),
        {
          countryCode: edition.countryCode,
          profileType: stage.profileType,
        },
      ),
    [edition.countryCode, edition.id, gameYear, stage.id, stage.profileType],
  );
  const recommendedCodes = getRecommendedRaceTacticalDoctrineCodes({
    stageType: stage.stageType,
    profileType: stage.profileType,
    weather,
    centerLevel,
  });
  const initialPrimaryDoctrine =
    briefing?.primaryDoctrine ??
    recommendedCodes[0] ??
    RACE_TACTICAL_DOCTRINE_CODES.find(
      (code) =>
        isRaceTacticalDoctrineUnlocked(code, centerLevel) &&
        isRaceTacticalDoctrineEligible({
          code,
          stageType: stage.stageType,
          profileType: stage.profileType,
          weather,
        }),
    ) ??
    "breakaway_control";
  const [primaryDoctrine, setPrimaryDoctrine] =
    useState<RaceTacticalDoctrineCode>(initialPrimaryDoctrine);
  const [primaryRiderIds, setPrimaryRiderIds] = useState<string[]>(() =>
    fillTacticalAssignments(
      initialPrimaryDoctrine,
      briefing?.primaryRiderIds ?? [],
      riders,
    ),
  );
  const [backupDoctrine, setBackupDoctrine] = useState<
    RaceTacticalDoctrineCode | ""
  >(briefing?.backupDoctrine ?? "");
  const [backupRiderIds, setBackupRiderIds] = useState<string[]>(() =>
    briefing?.backupDoctrine
      ? fillTacticalAssignments(
          briefing.backupDoctrine,
          briefing.backupRiderIds,
          riders,
        )
      : [],
  );
  const primaryDefinition = RACE_TACTICAL_DOCTRINES[primaryDoctrine];
  const backupDefinition = backupDoctrine
    ? RACE_TACTICAL_DOCTRINES[backupDoctrine]
    : null;
  const primaryIsEligible = isRaceTacticalDoctrineEligible({
    code: primaryDoctrine,
    stageType: stage.stageType,
    profileType: stage.profileType,
    weather,
  });
  const isValid =
    primaryIsEligible &&
    isRaceTacticalDoctrineUnlocked(primaryDoctrine, centerLevel) &&
    validateRaceTacticalAssignments(primaryDoctrine, primaryRiderIds) &&
    (!backupDoctrine ||
      (backupDoctrine !== primaryDoctrine &&
        isRaceTacticalDoctrineUnlocked(backupDoctrine, centerLevel) &&
        isRaceTacticalDoctrineEligible({
          code: backupDoctrine,
          stageType: stage.stageType,
          profileType: stage.profileType,
          weather,
        }) &&
        validateRaceTacticalAssignments(backupDoctrine, backupRiderIds)));
  const hasUnsavedChanges = JSON.stringify({ primaryDoctrine, primaryRiderIds, backupDoctrine, backupRiderIds }) !== JSON.stringify({
    primaryDoctrine: initialPrimaryDoctrine,
    primaryRiderIds: fillTacticalAssignments(initialPrimaryDoctrine, briefing?.primaryRiderIds ?? [], riders),
    backupDoctrine: briefing?.backupDoctrine ?? "",
    backupRiderIds: briefing?.backupDoctrine ? fillTacticalAssignments(briefing.backupDoctrine, briefing.backupRiderIds, riders) : [],
  });
  useUnsavedManagementChanges(isEditable && centerLevel >= 1 && hasUnsavedChanges);

  if (gameYear < 3 && centerLevel < 1) {
    return (
      <section className="border-t border-[#315B3E]/10 bg-[#F5F1E5] p-5 sm:p-7">
        <SectionTitle
          eyebrow="Centre tactique · Saison 3"
          title="Le briefing avancé arrive la saison prochaine"
          description="Le bâtiment permettra de choisir une doctrine conditionnelle avec un bénéfice borné, un coût certain et un débrief intégré à la simulation officielle."
        />
        <p className="mt-4 rounded-2xl border border-[#B98B18]/25 bg-white/70 px-4 py-3 text-xs font-bold leading-5 text-[#71580A]">
          Le Centre tactique sera constructible en S3 à partir de 3 M€. Les
          centres pilotes attribués manuellement peuvent être testés dès la S2.
        </p>
      </section>
    );
  }

  if (hasError) {
    return (
      <section className="border-t border-[#315B3E]/10 bg-[#FFF0ED] p-5 sm:p-7">
        <p className="text-sm font-black text-[#934137]">
          Le Centre tactique n’a pas pu être chargé. Le plan sportif reste
          intact et aucun briefing n’a été modifié.
        </p>
      </section>
    );
  }

  if (centerLevel < 1) {
    return (
      <section className="border-t border-[#315B3E]/10 bg-[#F5F1E5] p-5 sm:p-7">
        <SectionTitle
          eyebrow="Haute performance"
          title="Centre tactique requis"
          description="Construisez cette installation d’équipe pour ouvrir les doctrines, leurs contreparties et le débrief post-course."
        />
        <a
          href="/jeu/infrastructures"
          className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#0B302B] px-5 text-xs font-black text-white"
        >
          Voir le Centre tactique
        </a>
      </section>
    );
  }

  return (
    <section className="border-t border-[#315B3E]/10 bg-[#F5F1E5] p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <SectionTitle
          eyebrow={`Centre tactique · Niveau ${centerLevel}`}
          title="Briefing de doctrine"
          description="Une seule doctrine produit un effet. Son déclencheur, son bénéfice et sa dépense sont enregistrés avec la graine officielle."
        />
        {centerLevel >= 2 ? (
          <div className="rounded-2xl border border-[#315B3E]/12 bg-white px-4 py-3 text-right">
            <p className="text-[9px] font-black uppercase tracking-wide text-[#397A67]">
              Diagnostic parcours
            </p>
            <p className="mt-1 text-xs font-black text-[#0B302B]">
              {getRaceProfileLabel(stage)} · vent {weather.windSpeedKph} km/h
            </p>
          </div>
        ) : null}
      </div>

      <form action={action} className="mt-5">
        <input type="hidden" name="editionId" value={edition.id} />
        <input type="hidden" name="stageId" value={stage.id} />
        <input type="hidden" name="stageNumber" value={stage.stageNumber} />
        <input type="hidden" name="slug" value={edition.slug} />
        <input type="hidden" name="primaryDoctrine" value={primaryDoctrine} />
        <input
          type="hidden"
          name="primaryRiderIds"
          value={JSON.stringify(primaryRiderIds)}
        />
        <input type="hidden" name="backupDoctrine" value={backupDoctrine} />
        <input
          type="hidden"
          name="backupRiderIds"
          value={JSON.stringify(backupRiderIds)}
        />

        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
          <div className="rounded-2xl border border-[#315B3E]/12 bg-white p-4">
            <label className="text-[10px] font-black uppercase tracking-wide text-[#397A67]">
              Doctrine principale
              <select
                value={primaryDoctrine}
                disabled={!isEditable}
                onChange={(event) => {
                  const code = event.target.value as RaceTacticalDoctrineCode;
                  setPrimaryDoctrine(code);
                  setPrimaryRiderIds(fillTacticalAssignments(code, [], riders));
                  if (backupDoctrine === code) {
                    setBackupDoctrine("");
                    setBackupRiderIds([]);
                  }
                }}
                className="mt-2 min-h-11 w-full rounded-xl border border-[#315B3E]/18 bg-white px-3 text-xs font-bold normal-case tracking-normal text-[#0B302B] outline-none focus:border-[#278B70] disabled:bg-[#EDF2EF]"
              >
                {RACE_TACTICAL_DOCTRINE_CODES.map((code) => {
                  const definition = RACE_TACTICAL_DOCTRINES[code];
                  const unlocked = isRaceTacticalDoctrineUnlocked(
                    code,
                    centerLevel,
                  );
                  const eligible = isRaceTacticalDoctrineEligible({
                    code,
                    stageType: stage.stageType,
                    profileType: stage.profileType,
                    weather,
                  });
                  return (
                    <option
                      key={code}
                      value={code}
                      disabled={
                        !unlocked ||
                        !eligible ||
                        riders.length < definition.assignmentSlots.length
                      }
                    >
                      {definition.name}
                      {!unlocked
                        ? ` · N${definition.unlockLevel}`
                        : !eligible
                          ? " · conditions absentes"
                          : recommendedCodes.includes(code)
                            ? " · recommandé"
                            : ""}
                    </option>
                  );
                })}
              </select>
            </label>
            {centerLevel >= 2 && recommendedCodes[0] ? (
              <p className="mt-3 text-[10px] font-bold leading-4 text-[#176951]">
                Recommandation : {RACE_TACTICAL_DOCTRINES[recommendedCodes[0]].name}
              </p>
            ) : null}
          </div>

          <DoctrinePreview definition={primaryDefinition} />
        </div>

        <TacticalAssignmentGrid
          title="Affectations principales"
          doctrine={primaryDoctrine}
          riderIds={primaryRiderIds}
          riders={riders}
          disabled={!isEditable}
          onChange={setPrimaryRiderIds}
        />

        {centerLevel >= 4 ? (
          <div className="mt-5 rounded-2xl border border-[#B98B18]/25 bg-[#FFF9E8] p-4">
            <label className="text-[10px] font-black uppercase tracking-wide text-[#71580A]">
              Plan de repli conditionnel
              <select
                value={backupDoctrine}
                disabled={!isEditable}
                onChange={(event) => {
                  const code = event.target.value as
                    | RaceTacticalDoctrineCode
                    | "";
                  setBackupDoctrine(code);
                  setBackupRiderIds(
                    code ? fillTacticalAssignments(code, [], riders) : [],
                  );
                }}
                className="mt-2 min-h-11 w-full rounded-xl border border-[#B98B18]/25 bg-white px-3 text-xs font-bold normal-case tracking-normal text-[#3D351D] outline-none"
              >
                <option value="">Aucun plan de repli</option>
                {RACE_TACTICAL_DOCTRINE_CODES.map((code) => {
                  const definition = RACE_TACTICAL_DOCTRINES[code];
                  const eligible = isRaceTacticalDoctrineEligible({
                    code,
                    stageType: stage.stageType,
                    profileType: stage.profileType,
                    weather,
                  });
                  return (
                    <option
                      key={code}
                      value={code}
                      disabled={
                        code === primaryDoctrine ||
                        !isRaceTacticalDoctrineUnlocked(code, centerLevel) ||
                        !eligible ||
                        riders.length < definition.assignmentSlots.length
                      }
                    >
                      {definition.name}
                    </option>
                  );
                })}
              </select>
            </label>
            {backupDefinition ? (
              <>
                <div className="mt-4">
                  <DoctrinePreview definition={backupDefinition} compact />
                </div>
                <TacticalAssignmentGrid
                  title="Affectations du plan de repli"
                  doctrine={backupDefinition.code}
                  riderIds={backupRiderIds}
                  riders={riders}
                  disabled={!isEditable}
                  onChange={setBackupRiderIds}
                />
              </>
            ) : null}
          </div>
        ) : null}

        {centerLevel >= 5 ? (
          <p className="mt-4 rounded-xl border border-[#278B70]/20 bg-[#EAF5F0] px-4 py-3 text-xs font-bold text-[#176951]">
            {primaryIsEligible ? "Le profil et les conditions permettent ce plan." : "Ce plan ne correspond pas au profil ou aux conditions de l’étape."}{" "}
            {primaryRiderIds.filter(Boolean).length}/{primaryDefinition.assignmentSlots.length} coureurs affectés. Les effets sont limités à cette course.
          </p>
        ) : null}

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0B302B] px-5 py-4 text-white">
          <p className="max-w-2xl text-xs font-semibold leading-5 text-[#BFD1C6]">
            {isEditable && hasUnsavedChanges ? <span className="mb-1 block font-black text-[#F2C94C]">Modifications non enregistrées</span> : null}
            {isEditable
              ? "Enregistrez vos choix avant le départ. Le briefing s’applique uniquement à cette étape."
              : "Le départ est passé : ce briefing est consultable mais verrouillé."}
          </p>
          {isEditable ? (
            <SavePreparationButton
              disabled={!isValid}
              label="Enregistrer le briefing"
            />
          ) : null}
        </footer>
      </form>

      {centerLevel >= 2 && briefing?.report ? (
        <TacticalDebrief report={briefing.report} riders={riders} />
      ) : null}
    </section>
  );
}

function DoctrinePreview({
  definition,
  compact = false,
}: {
  definition: (typeof RACE_TACTICAL_DOCTRINES)[RaceTacticalDoctrineCode];
  compact?: boolean;
}) {
  return (
    <div className={`grid gap-2 ${compact ? "" : "sm:grid-cols-3"}`}>
      <TacticalFact label="Déclencheur" value={definition.trigger} />
      <TacticalFact label="Bénéfice possible" value={definition.benefit} />
      <TacticalFact label="Coût / risque" value={definition.cost} danger />
    </div>
  );
}

function TacticalFact({
  label,
  value,
  danger = false,
}: {
  label: string;
  value: string;
  danger?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border px-3 py-3 ${
        danger
          ? "border-[#C8574A]/20 bg-[#FFF0ED]"
          : "border-[#315B3E]/10 bg-white"
      }`}
    >
      <p className="text-[9px] font-black uppercase tracking-wide text-[#397A67]">
        {label}
      </p>
      <p className="mt-1 text-[10px] font-semibold leading-4 text-[#315B3E]">
        {value}
      </p>
    </div>
  );
}

function TacticalAssignmentGrid({
  title,
  doctrine,
  riderIds,
  riders,
  disabled,
  onChange,
}: {
  title: string;
  doctrine: RaceTacticalDoctrineCode;
  riderIds: string[];
  riders: RacePreparationRider[];
  disabled: boolean;
  onChange: (riderIds: string[]) => void;
}) {
  const definition = RACE_TACTICAL_DOCTRINES[doctrine];

  return (
    <div className="mt-4">
      <p className="text-[10px] font-black uppercase tracking-wide text-[#397A67]">
        {title}
      </p>
      <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
        {definition.assignmentSlots.map((slot, index) => (
          <label
            key={slot.key}
            className="rounded-xl border border-[#315B3E]/12 bg-white p-3"
          >
            <span className="block text-xs font-black text-[#0B302B]">
              {slot.label}
            </span>
            <span className="mt-1 block text-[9px] font-semibold leading-4 text-[#66877C]">
              {slot.hint}
            </span>
            <select
              value={riderIds[index] ?? ""}
              disabled={disabled}
              onChange={(event) => {
                const next = [...riderIds];
                next[index] = event.target.value;
                onChange(next);
              }}
              className="mt-2 min-h-10 w-full rounded-lg border border-[#315B3E]/18 bg-white px-2 text-xs font-bold text-[#0B302B] outline-none disabled:bg-[#EDF2EF]"
            >
              <option value="">Choisir un coureur</option>
              {riders.map((rider) => (
                <option
                  key={rider.riderId}
                  value={rider.riderId}
                  disabled={
                    riderIds.includes(rider.riderId) &&
                    riderIds[index] !== rider.riderId
                  }
                >
                  {rider.firstName} {rider.lastName}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}

function TacticalDebrief({
  report,
  riders,
}: {
  report: NonNullable<RaceTacticalPreparationPlan["report"]>;
  riders: RacePreparationRider[];
}) {
  const riderNameById = new Map(
    riders.map((rider) => [
      rider.riderId,
      `${rider.firstName} ${rider.lastName}`,
    ]),
  );

  return (
    <div className="mt-5 rounded-2xl border border-[#278B70]/20 bg-white p-4">
      <p className="text-[10px] font-black uppercase tracking-wide text-[#278B70]">
        Historique · Débrief officiel
      </p>
      <p className="mt-2 text-sm font-black text-[#0B302B]">{report.summary}</p>
      <ul className="mt-2 space-y-1 text-xs font-semibold text-[#66877C]">
        {report.impacts.map((impact) => (
          <li key={impact}>• {impact}</li>
        ))}
        {report.energyCosts.map((cost) => (
          <li key={`${cost.riderId}:${cost.percentage}`}>
            • {riderNameById.get(cost.riderId) ?? "Coureur"} : −{cost.percentage} % d’énergie
          </li>
        ))}
      </ul>
    </div>
  );
}

function fillTacticalAssignments(
  doctrine: RaceTacticalDoctrineCode,
  currentRiderIds: string[],
  riders: RacePreparationRider[],
) {
  const requiredCount =
    RACE_TACTICAL_DOCTRINES[doctrine].assignmentSlots.length;
  const availableRiderIds = new Set(riders.map((rider) => rider.riderId));
  const selected = currentRiderIds
    .filter(
      (riderId, index) =>
        availableRiderIds.has(riderId) &&
        currentRiderIds.indexOf(riderId) === index,
    )
    .slice(0, requiredCount);

  for (const rider of riders) {
    if (selected.length >= requiredCount) break;
    if (!selected.includes(rider.riderId)) selected.push(rider.riderId);
  }

  return selected;
}

function TimeTrialPreparationForm({
  action,
  edition,
  stage,
  riders,
  strategy,
  now,
  equipmentPlanning,
  equipmentError,
  equipmentSaveStatus,
  initiallyOpen,
  renderContent,
  onToggle,
  showEquipment,
  federationCountryCode,
  readOnly,
  roles,
  setRoles,
  lockedTourLeaderRiderId,
  initialRoles,
}: {
  action: (formData: FormData) => Promise<void>;
  edition: RacePreparationWorkspaceEdition;
  stage: RaceCalendarStage;
  riders: RacePreparationRider[];
  strategy: RaceStagePreparationPlan;
  now: Date;
  equipmentPlanning: RaceEquipmentPlanningData | null;
  equipmentError: boolean;
  equipmentSaveStatus: string | null;
  initiallyOpen: boolean;
  renderContent: boolean;
  onToggle: (open: boolean) => void;
  showEquipment: boolean;
  federationCountryCode?: string;
  readOnly: boolean;
  roles: Record<string, RaceRole>;
  setRoles: Dispatch<SetStateAction<Record<string, RaceRole>>>;
  lockedTourLeaderRiderId: string | null;
  initialRoles: Record<string, RaceRole>;
}) {
  const initializeDetailsElement = useInitialDetailsOpen(initiallyOpen);
  const isTeamTimeTrial = stage.stageType === "team_time_trial";
  const defaultRelayShares = getDefaultTeamTimeTrialRelayShares(
    riders.map((rider) => rider.riderId),
  );
  const initialPlans: Record<string, TimeTrialRiderPlan> =
    Object.fromEntries(
      riders.map((rider) => [
        rider.riderId,
        rider.timeTrialPlans[stage.id] ?? {
          effortMode: "normal" as const,
          relaySharePct: isTeamTimeTrial
            ? defaultRelayShares[rider.riderId]
            : null,
        },
      ]),
    );
  const [plans, setPlans] = useState<Record<string, TimeTrialRiderPlan>>(() => initialPlans);
  const liveState = getStageLiveState(stage, now);
  const isEditable = !readOnly && liveState.status === "scheduled";
  const hasUnsavedChanges = JSON.stringify({ plans, roles }) !== JSON.stringify({ plans: initialPlans, roles: initialRoles });
  useUnsavedManagementChanges(isEditable && hasUnsavedChanges);
  const relayTotal = riders.reduce(
    (total, rider) => total + (plans[rider.riderId]?.relaySharePct ?? 0),
    0,
  );
  const hasUniqueTeamTimeTrialRoles =
    Object.values(roles).filter((role) => role === "leader").length <= 1 &&
    Object.values(roles).filter(isRaceProtectedRiderRole).length <= 1 &&
    Object.values(roles).filter(isRaceSprinterRole).length <= 1;
  const isValid =
    !isTeamTimeTrial ||
    (Math.abs(relayTotal - 100) < 0.001 && hasUniqueTeamTimeTrialRoles);
  const serializedPlans = JSON.stringify(
    riders.map((rider) => ({
      riderId: rider.riderId,
      effortMode: plans[rider.riderId]?.effortMode ?? "normal",
      relaySharePct: isTeamTimeTrial
        ? (plans[rider.riderId]?.relaySharePct ?? 0)
        : null,
    })),
  );

  return (
    <details
      ref={initializeDetailsElement}
      id={`etape-${stage.id}`}
      onToggle={(event) => onToggle(event.currentTarget.open)}
      className="scroll-mt-5 overflow-hidden rounded-3xl border border-[#315B3E]/15 bg-white shadow-[0_18px_45px_rgba(19,60,46,0.1)]"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-7">
        <span className="min-w-0">
          <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-[#397A67]">
            {edition.raceFormat === "stage_race"
              ? `Étape ${stage.stageNumber}`
              : "Course"}
          </span>
          <span className="mt-1 block truncate text-lg font-black text-[#0B302B]">
            {stage.name}
          </span>
          <span className="mt-1 block text-xs font-semibold text-[#66877C]">
            {RACE_STAGE_TYPE_LABELS[stage.stageType]} · {stage.distanceKm} km ·{" "}
            {getRaceProfileLabel(stage)} · {formatStageDeparture(stage.departureAt)}
          </span>
        </span>
        <span
          className={`rounded-full px-3 py-1.5 text-[10px] font-black uppercase tracking-wide ${
            isEditable
              ? strategy.timeTrialUpdatedAt
                ? "bg-[#F2C94C]/20 text-[#7B6110]"
                : "bg-[#278B70]/12 text-[#176951]"
              : "bg-[#315B3E]/10 text-[#66877C]"
          }`}
        >
          {isEditable
            ? hasUnsavedChanges ? "Modifications non enregistrées" : strategy.timeTrialUpdatedAt
              ? "Plan enregistré"
              : "À préparer"
            : liveState.status === "live"
              ? "En cours · verrouillé"
              : "Verrouillé"}
        </span>
      </summary>

      {renderContent ? (
        <>
          <StageProfileOverview stage={stage} />

      <div className="border-t border-[#315B3E]/12 bg-[#F8FBF9] px-5 py-3 sm:px-7">
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#397A67]">
          Préparatifs sportifs
        </p>
      </div>

      <form action={action}>
        {federationCountryCode ? (
          <input type="hidden" name="countryCode" value={federationCountryCode} />
        ) : null}
        <input type="hidden" name="editionId" value={edition.id} />
        <input type="hidden" name="stageId" value={stage.id} />
        <input type="hidden" name="stageNumber" value={stage.stageNumber} />
        <input type="hidden" name="stageType" value={stage.stageType} />
        <input type="hidden" name="slug" value={edition.slug} />
        <input type="hidden" name="timeTrialPlans" value={serializedPlans} />
        {isTeamTimeTrial ? (
          <>
            <input type="hidden" name="objective" value={strategy.objective} />
            <input
              type="hidden"
              name="collectivePosture"
              value={strategy.collectivePosture}
            />
            <input
              type="hidden"
              name="breakawayPolicy"
              value={strategy.breakawayPolicy}
            />
            <input
              type="hidden"
              name="chasePolicy"
              value={strategy.chasePolicy}
            />
            <input
              type="hidden"
              name="lieutenantRiderId"
              value={strategy.lieutenantRiderId ?? ""}
            />
            <input
              type="hidden"
              name="dangerPacerRiderId"
              value={strategy.dangerPacerRiderId ?? ""}
            />
            <input
              type="hidden"
              name="breakawayRiderId"
              value={strategy.breakawayRiderId ?? ""}
            />
            <input
              type="hidden"
              name="attackOrders"
              value={JSON.stringify(strategy.attackOrders)}
            />
          </>
        ) : null}

        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionTitle
              eyebrow={isTeamTimeTrial ? "Relais collectifs" : "Gestion de l’effort"}
              title={
                isTeamTimeTrial
                  ? "Construire le train du contre-la-montre"
                  : "Choisir la dépense de chaque coureur"
              }
              description={
                isTeamTimeTrial
                  ? "Le pourcentage de relais fixe la contribution de chacun au rythme collectif et sa dépense de forme."
                  : "Un effort prudent préserve la forme ; tout donner procure un petit gain chronométrique mais double le coût de forme par rapport au rythme normal."
              }
            />
            {isTeamTimeTrial ? (
              <div
                className={`rounded-2xl border px-4 py-3 text-right ${
                  isValid
                    ? "border-[#278B70]/25 bg-[#EAF5F0] text-[#176951]"
                    : "border-[#C8574A]/30 bg-[#FFF0ED] text-[#934137]"
                }`}
              >
                <p className="text-[9px] font-black uppercase tracking-wide">
                  Total des relais
                </p>
                <p className="mt-0.5 text-xl font-black tabular-nums">
                  {relayTotal.toLocaleString("fr-FR", {
                    maximumFractionDigits: 1,
                  })} %
                </p>
              </div>
            ) : null}
          </div>

          {isTeamTimeTrial ? (
            <section className="mt-5 rounded-2xl border border-[#278B70]/20 bg-[#EAF5F0] p-4">
              <SectionTitle
                eyebrow="Noyau à préserver"
                title="Leader et coureur protégé"
                description={
                  lockedTourLeaderRiderId
                    ? "Le leader déclaré pour le tour reste verrouillé. S’il ne peut plus tenir le rythme prévu, l’équipe ralentit pour le conserver dans le collectif."
                    : "Le leader et le coureur protégé sont attendus par le collectif. Les autres coureurs peuvent cesser de relayer avant de décrocher réellement."
                }
              />
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {riders.map((rider) => {
                  const role = roles[rider.riderId] ?? rider.generalRole;
                  const isLockedTourLeader =
                    rider.riderId === lockedTourLeaderRiderId;
                  return (
                    <label
                      key={rider.riderId}
                      className="rounded-xl border border-[#315B3E]/12 bg-white p-3"
                    >
                      <span className="block truncate text-xs font-black text-[#0B302B]">
                        {rider.firstName} {rider.lastName}
                      </span>
                      <span className="mt-0.5 block text-[9px] font-bold uppercase tracking-wide text-[#789487]">
                        Général · {RACE_ROLE_LABELS[rider.generalRole]}
                      </span>
                      {rider.personalityKey ? (
                        <span className="mt-1.5 block text-[#42675E]">
                          <RiderPersonalityBadge personality={rider.personalityKey} compact showDescription />
                        </span>
                      ) : null}
                      {isLockedTourLeader ? (
                        <>
                          <span className="mt-1 inline-flex rounded-full bg-[#278B70]/12 px-2 py-1 text-[9px] font-black uppercase tracking-wide text-[#176951]">
                            Leader du tour · verrouillé
                          </span>
                          <input
                            type="hidden"
                            name="stageRoles"
                            value={`${rider.riderId}:leader`}
                          />
                        </>
                      ) : null}
                      <select
                        name="stageRoles"
                        value={`${rider.riderId}:${role}`}
                        disabled={!isEditable || isLockedTourLeader}
                        onChange={(event) => {
                          const nextRole = event.target.value
                            .split(":")
                            .at(-1) as RaceRole;
                          setRoles((current) => ({
                            ...current,
                            [rider.riderId]: nextRole,
                          }));
                        }}
                        className="mt-3 min-h-10 w-full rounded-xl border border-[#315B3E]/18 bg-white px-2 text-xs font-bold text-[#0B302B] outline-none focus:border-[#278B70] disabled:bg-[#EDF2EF] disabled:text-[#66877C]"
                      >
                        {RACE_ROLES.map((candidateRole) => {
                          const isTaken = riders.some((candidate) => {
                            if (candidate.riderId === rider.riderId) return false;
                            const selectedRole = roles[candidate.riderId];
                            if (!selectedRole) return false;
                            if (candidateRole === "leader") {
                              return selectedRole === "leader";
                            }
                            if (candidateRole === "protected_rider") {
                              return selectedRole === "protected_rider";
                            }
                            return (
                              isRaceSprinterRole(candidateRole) &&
                              isRaceSprinterRole(selectedRole)
                            );
                          });
                          const isReservedTourLeaderRole =
                            candidateRole === "leader" &&
                            Boolean(lockedTourLeaderRiderId) &&
                            !isLockedTourLeader;
                          return (
                            <option
                              key={candidateRole}
                              value={`${rider.riderId}:${candidateRole}`}
                              disabled={isTaken || isReservedTourLeaderRole}
                            >
                              {RACE_ROLE_LABELS[candidateRole]}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  );
                })}
              </div>
            </section>
          ) : null}

          <div className="mt-5 grid gap-3 lg:grid-cols-2">
            {riders.map((rider) => {
              const plan = plans[rider.riderId] ?? {
                effortMode: "normal" as const,
                relaySharePct: isTeamTimeTrial
                  ? defaultRelayShares[rider.riderId]
                  : null,
              };
              return (
                <article
                  key={rider.riderId}
                  className="rounded-2xl border border-[#315B3E]/12 bg-[#F8FBF9] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-black text-[#0B302B]">
                        <span>{rider.firstName} {rider.lastName}</span>
                        {isTeamTimeTrial ? (
                          <RiderPersonalityBadge personality={rider.personalityKey} compact />
                        ) : null}
                      </p>
                      <p className="mt-1 text-[10px] font-bold text-[#66877C]">
                        CLM {rider.ratings.timeTrial} · END {rider.ratings.endurance} · RES {rider.ratings.resistance}
                      </p>
                      {!isTeamTimeTrial && rider.personalityKey ? (
                        <div className="mt-1.5 text-[#42675E]">
                          <RiderPersonalityBadge personality={rider.personalityKey} compact showDescription />
                        </div>
                      ) : null}
                    </div>
                    {isTeamTimeTrial ? (
                      <label className="text-right text-[9px] font-black uppercase tracking-wide text-[#397A67]">
                        Temps en tête
                        <span className="mt-1 flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            inputMode="numeric"
                            value={plan.relaySharePct ?? 0}
                            disabled={!isEditable}
                            onChange={(event) =>
                              setPlans((current) => ({
                                ...current,
                                [rider.riderId]: {
                                  ...plan,
                                  relaySharePct: Number(event.target.value),
                                },
                              }))
                            }
                            className="h-10 w-20 rounded-xl border border-[#315B3E]/18 bg-white px-2 text-right text-sm font-black text-[#0B302B] outline-none focus:border-[#278B70] disabled:bg-[#EDF2EF]"
                          />
                          <span className="text-xs">%</span>
                        </span>
                      </label>
                    ) : null}
                  </div>

                  <RiderRatingsGrid ratings={rider.ratings} />
                  <label className="mt-3 block text-[10px] font-black uppercase tracking-wide text-[#397A67]">
                    Degré de dépense
                    <select
                      value={plan.effortMode}
                      disabled={!isEditable}
                      onChange={(event) =>
                        setPlans((current) => ({
                          ...current,
                          [rider.riderId]: {
                            ...plan,
                            effortMode: event.target.value as TimeTrialEffortMode,
                          },
                        }))
                      }
                      className="mt-1.5 min-h-11 w-full rounded-xl border border-[#315B3E]/18 bg-white px-3 text-xs font-bold normal-case tracking-normal text-[#0B302B] outline-none focus:border-[#278B70] disabled:bg-[#EDF2EF]"
                    >
                      {TIME_TRIAL_EFFORT_MODES.map((effortMode) => (
                        <option key={effortMode} value={effortMode}>
                          {TIME_TRIAL_EFFORT_LABELS[effortMode]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="mt-2 text-[10px] font-semibold leading-4 text-[#66877C]">
                    {TIME_TRIAL_EFFORT_DESCRIPTIONS[plan.effortMode]}
                  </p>
                </article>
              );
            })}
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#315B3E]/10 bg-[#0B302B] px-5 py-4 text-white sm:px-7">
          <p className="max-w-2xl text-xs font-semibold leading-5 text-[#BFD1C6]">
            {isEditable
              ? isValid
                ? "Ces consignes seront lues au départ et intégrées à la simulation officielle."
                : hasUniqueTeamTimeTrialRoles
                  ? "Ajustez les relais : leur somme doit être exactement égale à 100 %."
                  : "Un seul leader, un seul coureur protégé et un seul sprinteur peuvent être désignés."
              : "Le départ est passé : ce plan reste consultable et ne peut plus être modifié."}
          </p>
          {isEditable ? <SavePreparationButton disabled={!isValid} /> : null}
        </footer>
      </form>

          {showEquipment ? (
            <StageEquipmentSection
              edition={edition}
              stage={stage}
              riders={riders}
              planning={equipmentPlanning}
              hasError={equipmentError}
              saveStatus={equipmentSaveStatus}
            />
          ) : null}
        </>
      ) : null}
    </details>
  );
}

function StageProfileOverview({ stage }: { stage: RaceCalendarStage }) {
  return (
    <section className="border-t border-[#315B3E]/12 bg-white p-5 sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#397A67]">
            Profil de l’étape
          </p>
          <h3 className="mt-1 text-base font-black text-[#0B302B]">
            {RACE_STAGE_TYPE_LABELS[stage.stageType]} · {getRaceProfileLabel(stage)}
          </h3>
        </div>
        <span className="rounded-full bg-[#EAF5F0] px-3 py-1 text-[10px] font-black uppercase tracking-wide text-[#176951]">
          {stage.distanceKm} km
        </span>
      </div>
      <div className="mt-4 rounded-2xl border border-[#315B3E]/10 bg-[#F8FBF9] p-3 sm:p-4">
        <RaceStageProfile segments={stage.segments} showLegend />
      </div>
    </section>
  );
}

function StageEquipmentSection({
  edition,
  stage,
  riders,
  planning,
  hasError,
  saveStatus,
}: {
  edition: RacePreparationWorkspaceEdition;
  stage: RaceCalendarStage;
  riders: RacePreparationRider[];
  planning: RaceEquipmentPlanningData | null;
  hasError: boolean;
  saveStatus: string | null;
}) {
  return (
    <details className="border-t border-[#315B3E]/12 bg-[#0B302B] text-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 sm:px-7">
        <span>
          <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-[#9BE0BC]">
            Équipements de l’étape
          </span>
          <span className="mt-1 block text-sm font-black text-white">
            Vélo et tenue des coureurs engagés
          </span>
        </span>
        <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-[#D6DFD2]">
          Ouvrir
        </span>
      </summary>
      <div className="border-t border-white/10 px-5 pb-5 sm:px-7 sm:pb-7">
        {planning ? (
          <RaceEquipmentPlanner
            key={`${edition.id}:${stage.id}`}
            editionId={edition.id}
            slug={edition.slug}
            isStageRace={edition.raceFormat === "stage_race"}
            riders={riders}
            planning={planning}
            fixedStageId={stage.id}
            savedStageId={stage.id}
            saveStatus={saveStatus}
          />
        ) : (
          <p className="mt-4 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-semibold leading-5 text-[#D6DFD2]">
            {hasError
              ? "Le matériel n’a pas pu être chargé. Les préparatifs sportifs restent disponibles."
              : "Aucun inventaire matériel n’est disponible pour cette équipe."}
          </p>
        )}
      </div>
    </details>
  );
}

function RiderRatingsGrid({ ratings }: { ratings: RiderRatings }) {
  return (
    <div className="mt-3 flex flex-wrap gap-1" aria-label="Notes du coureur">
      {RACE_PREPARATION_RATING_AXES.map((axis) => {
        const rating = ratings[axis.key];
        return (
          <span
            key={axis.key}
            title={axis.label}
            className={`inline-flex min-w-[2.85rem] items-center justify-between gap-1 rounded-md border px-1.5 py-1 text-[9px] font-black ${getRiderRatingColorClasses(rating, axis.importance)}`}
          >
            <span className="opacity-70">{axis.shortLabel}</span>
            <span>{rating}</span>
          </span>
        );
      })}
    </div>
  );
}

function SectionTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div>
      <p className="text-[10px] font-black uppercase tracking-[0.17em] text-[#397A67]">
        {eyebrow}
      </p>
      <h3 className="mt-1 text-base font-black text-[#0B302B]">{title}</h3>
      <p className="mt-1 max-w-3xl text-xs font-semibold leading-5 text-[#66877C]">
        {description}
      </p>
    </div>
  );
}

function StrategySelect({
  name,
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  name: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="text-xs font-black text-[#315B3E]">
      {label}
      <select
        name={name}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 min-h-11 w-full rounded-xl border border-[#315B3E]/18 bg-white px-3 text-xs font-bold text-[#0B302B] outline-none focus:border-[#278B70] disabled:bg-[#EDF2EF] disabled:text-[#66877C]"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function MissionSelect({
  name,
  label,
  hint,
  value,
  riders,
  unavailableIds,
  disabled,
  onChange,
}: {
  name: string;
  label: string;
  hint?: string;
  value: string;
  riders: RacePreparationRider[];
  unavailableIds: string[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="rounded-2xl border border-[#315B3E]/12 bg-white p-3 text-xs font-black text-[#315B3E]">
      <span className="block">{label}</span>
      {hint ? (
        <span className="mt-1 block text-[10px] font-semibold leading-4 text-[#66877C]">
          {hint}
        </span>
      ) : null}
      <select
        name={name}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 min-h-11 w-full rounded-xl border border-[#315B3E]/18 bg-white px-2 text-xs font-bold text-[#0B302B] outline-none focus:border-[#278B70] disabled:bg-[#EDF2EF] disabled:text-[#66877C]"
      >
        <option value="">Aucun coureur désigné</option>
        {riders.map((rider) => (
          <option
            key={rider.riderId}
            value={rider.riderId}
            disabled={
              rider.riderId !== value && unavailableIds.includes(rider.riderId)
            }
          >
            {rider.firstName} {rider.lastName}
          </option>
        ))}
      </select>
    </label>
  );
}

function AttackSelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="min-w-0 text-[10px] font-black uppercase tracking-wide text-[#6F5812]">
      {label}
      <select
        title={options.find((option) => option.value === value)?.label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 min-h-10 w-full min-w-0 max-w-full rounded-xl border border-[#B98B18]/25 bg-white px-2 text-xs font-bold normal-case tracking-normal text-[#3D351D] outline-none focus:border-[#B98B18] disabled:bg-[#F3ECD9]"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function SavePreparationButton({
  disabled,
  label = "Enregistrer ce plan",
}: {
  disabled: boolean;
  label?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className="min-h-11 rounded-xl bg-[#F2C94C] px-5 text-xs font-black text-[#17261E] transition hover:bg-[#F7D96C] disabled:cursor-not-allowed disabled:opacity-45"
    >
      {pending ? "Enregistrement…" : label}
    </button>
  );
}

function updateAttackOrder(
  setAttackOrders: Dispatch<SetStateAction<RaceAttackOrder[]>>,
  index: number,
  update: Partial<RaceAttackOrder>,
) {
  setAttackOrders((current) =>
    current.map((order, candidateIndex) =>
      candidateIndex === index ? { ...order, ...update } : order,
    ),
  );
}

function useInitialDetailsOpen(initiallyOpen: boolean) {
  const initializedRef = useRef(false);

  return useCallback(
    (element: HTMLDetailsElement | null) => {
      if (!element || initializedRef.current) return;
      element.open = initiallyOpen;
      initializedRef.current = true;
    },
    [initiallyOpen],
  );
}

function resolveStagePreparationPlan(
  plan: RacePreparationEditionPlan,
  stageId: string,
): RaceStagePreparationPlan {
  return (
    plan.stages[stageId] ?? {
      teamId: plan.teamId,
      objective: DEFAULT_RACE_TEAM_STRATEGY.objective,
      collectivePosture: DEFAULT_RACE_TEAM_STRATEGY.collectivePosture,
      breakawayPolicy: DEFAULT_RACE_TEAM_STRATEGY.breakawayPolicy,
      chasePolicy: DEFAULT_RACE_TEAM_STRATEGY.chasePolicy,
      lieutenantRiderId: null,
      dangerPacerRiderId: null,
      protectorRiderId: null,
      breakawayRiderId: null,
      attackOrders: [],
      updatedAt: null,
      timeTrialUpdatedAt: null,
    }
  );
}

function formatRaceMenuDateRange({
  startDepartureAt,
  endDepartureAt,
  startDayNumber,
  endDayNumber,
}: Pick<
  RacePreparationWorkspaceNavigationEdition,
  | "startDepartureAt"
  | "endDepartureAt"
  | "startDayNumber"
  | "endDayNumber"
>) {
  const firstDate = startDepartureAt
    ? RACE_MENU_DATE_FORMATTER.format(new Date(startDepartureAt))
    : startDayNumber !== null
      ? `J${startDayNumber}`
      : "Date à confirmer";
  const lastDate = endDepartureAt
    ? RACE_MENU_DATE_FORMATTER.format(new Date(endDepartureAt))
    : endDayNumber !== null
      ? `J${endDayNumber}`
      : firstDate;

  return firstDate === lastDate ? firstDate : `${firstDate} → ${lastDate}`;
}

function formatStageDeparture(value: string | null) {
  if (!value) return "Départ à confirmer";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  }).format(new Date(value));
}
