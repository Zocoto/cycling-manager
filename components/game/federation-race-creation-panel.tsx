"use client";

import { gameSeasonDayCount } from "@/lib/game/season-clock";

import { useActionState, useState } from "react";

import {
  cancelFederationRaceAction,
  castFederationRaceVoteAction,
  saveFederationRaceDraftAction,
  submitFederationRaceVoteAction,
} from "@/app/jeu/federations/governance-actions";
import { initialFederationGovernanceActionState } from "@/lib/game/federation-action-states";
import {
  FEDERATION_RACE_CATEGORY_OPTIONS,
  FEDERATION_RACE_CREATION_START_GAME_YEAR,
  getFederationRaceCost,
  getFederationRaceScheduledSlot,
  getFederationRaceStageDistance,
  getFederationRaceTimeTrialError,
  type FederationRaceCategoryCode,
  type FederationRaceDaySlot,
  type FederationRaceFormat,
  type FederationRaceProfileType,
  type FederationRaceStageBlueprint,
  type FederationRaceStageType,
  type FederationRaceSurfaceType,
  type FederationRaceTerrainType,
} from "@/lib/game/federation-race-creation";
import type {
  FederationRaceCalendarDay,
  FederationRaceCreationState,
} from "@/services/federation-race-creation";

const fieldClassName =
  "min-h-11 w-full rounded-xl border border-[#315B3E]/18 bg-white px-3 text-sm font-bold text-[#183F37] outline-none transition focus:border-[var(--federation-secondary,#278B70)] disabled:cursor-not-allowed disabled:bg-[#EEF3F1]";

const STAGE_TYPE_OPTIONS: Array<{
  value: FederationRaceStageType;
  label: string;
}> = [
  { value: "road", label: "Route" },
  { value: "individual_time_trial", label: "CLM individuel" },
  { value: "team_time_trial", label: "CLM par équipes" },
  { value: "prologue", label: "Prologue" },
];

const PROFILE_OPTIONS: Array<{
  value: FederationRaceProfileType;
  label: string;
}> = [
  { value: "flat", label: "Plaine" },
  { value: "hilly", label: "Vallonné" },
  { value: "mountain", label: "Montagne" },
  { value: "cobbles", label: "Pavés" },
  { value: "mixed", label: "Mixte" },
  { value: "time_trial", label: "Chrono" },
];

const TERRAIN_OPTIONS: Array<{
  value: FederationRaceTerrainType;
  label: string;
}> = [
  { value: "flat", label: "Plat" },
  { value: "climb", label: "Montée" },
  { value: "descent", label: "Descente" },
];

export function FederationRaceCreationPanel({
  countryCode,
  gameYear,
  state,
}: {
  countryCode: string;
  gameYear: number;
  state: FederationRaceCreationState;
}) {
  const editableProject =
    state.project && ["draft", "rejected"].includes(state.project.status)
      ? state.project
      : null;
  const [actionState, action, pending] = useActionState(
    saveFederationRaceDraftAction,
    initialFederationGovernanceActionState,
  );
  const [submitState, submitAction, submitPending] = useActionState(
    submitFederationRaceVoteAction,
    initialFederationGovernanceActionState,
  );
  const [voteState, voteAction, votePending] = useActionState(
    castFederationRaceVoteAction,
    initialFederationGovernanceActionState,
  );
  const [cancelState, cancelAction, cancelPending] = useActionState(
    cancelFederationRaceAction,
    initialFederationGovernanceActionState,
  );
  const [raceFormat, setRaceFormat] =
    useState<FederationRaceFormat>(editableProject?.raceFormat ?? "one_day");
  const [categoryCode, setCategoryCode] =
    useState<FederationRaceCategoryCode>(editableProject?.categoryCode ?? "national");
  const [startDay, setStartDay] = useState(editableProject?.startDay ?? 12);
  const [startSlot, setStartSlot] =
    useState<FederationRaceDaySlot>(editableProject?.startSlot ?? "early");
  const [stages, setStages] = useState<FederationRaceStageBlueprint[]>(
    editableProject?.stages.length ? editableProject.stages : [createDefaultStage(1)],
  );
  const selectedCategoryThreshold =
    categoryCode === "continental"
      ? state.score.continentalThreshold
      : state.score.threshold;
  const cost = getFederationRaceCost({ categoryCode, stageCount: stages.length });
  const timeTrialError = getFederationRaceTimeTrialError(state.targetGameYear, raceFormat, stages);
  const scheduleAvailable = startDay >= 2 && (
    state.calendarStatus === "pending" || isScheduleAvailable(state.calendar, startDay, startSlot, stages.length)
  );
  const canAfford = Boolean(
    editableProject &&
      state.availableBalance >= editableProject.cost.creationMoney &&
      state.viewerReputation >= editableProject.cost.creationReputation,
  );
  const savedScheduleAvailable = Boolean(editableProject && isScheduleAvailable(
    state.calendar, editableProject.startDay, editableProject.startSlot, editableProject.stages.length,
  ));

  const setFormat = (format: FederationRaceFormat) => {
    setRaceFormat(format);
    setStages((current) => {
      if (format === "one_day") return [current[0] ?? createDefaultStage(1)];
      return current.length >= 2
        ? current
        : [current[0] ?? createDefaultStage(1), createDefaultStage(2)];
    });
  };

  return (
    <section id="creation-course" className="scroll-mt-24 overflow-hidden rounded-[2rem] border border-[#315B3E]/12 bg-white shadow-[0_16px_45px_rgba(19,60,46,0.07)]">
      <div className="grid gap-6 bg-[linear-gradient(135deg,var(--federation-primary,#102F2A)_0%,var(--federation-secondary,#176951)_100%)] p-6 text-white sm:p-8 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#9BE0BC]">
            Homologation fédérale
          </p>
          <h2 className="mt-2 text-3xl font-black sm:text-4xl">
            Créer une course du pays
          </h2>
          <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#D6E9E2]">
            Les clubs de la fédération votent sur le projet. Une fois homologuée,
            la course rejoint le calendrier de la saison suivante.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-5 py-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.13em] text-[#B8DDCF]">
              Indice d’homologation
            </p>
            <p className="mt-1 text-3xl font-black">
              {state.score.total}
              <span className="text-base text-[#B8DDCF]">
                /{state.score.threshold}
              </span>
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-[0.1em] ${
              state.score.eligible
                ? "bg-[var(--federation-accent,#9BE0BC)] text-[var(--federation-primary,#123F36)]"
                : "bg-[#F2C94C] text-[#4A3A00]"
            }`}
          >
            {state.score.eligible ? "Seuil atteint" : "À consolider"}
          </span>
        </div>
      </div>

      <div className="space-y-6 p-6 sm:p-8">
        <ScoreBreakdown state={state} />
        {state.viewerIsPresident && state.voteWindowOpen && state.voteDeadline && (!state.project || editableProject) ? (
          <p className="rounded-xl bg-[#F1F7F4] px-4 py-3 text-sm font-bold text-[#345951]">
            Ouverture du vote jusqu’au {formatDateTime(state.voteDeadline)} (heure de Paris).
          </p>
        ) : null}
        {state.project?.status === "rejected" && state.project.decisionError === "schedule_unavailable" ? (
          <p role="status" className="rounded-xl bg-[#FFF9DE] px-4 py-3 text-sm font-bold text-[#65571C]">
            Le projet a été approuvé, mais son créneau ou sa saison cible n’est plus disponible. La réservation a été remboursée.
          </p>
        ) : null}

        {state.project?.status === "voting" ? (
          <VotingProject
            countryCode={countryCode}
            project={state.project}
            canVote={state.canVote}
            action={voteAction}
            actionState={voteState}
            pending={votePending}
          />
        ) : state.project && ["scheduled", "active"].includes(state.project.status) ? (
          <ScheduledProject
            countryCode={countryCode}
            project={state.project}
            canCancel={state.canCancel}
            action={cancelAction}
            actionState={cancelState}
            pending={cancelPending}
          />
        ) : state.canCreate ? (
          <>
          <form action={action} className="space-y-6">
            <input type="hidden" name="countryCode" value={countryCode} />
            <input
              type="hidden"
              name="blueprint"
              value={JSON.stringify({
                raceFormat,
                categoryCode,
                startDay,
                startSlot,
                stages,
              })}
            />

            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
              <Field label="Nom officiel" className="xl:col-span-2">
                <input
                  className={fieldClassName}
                  name="name"
                  minLength={4}
                  maxLength={80}
                  placeholder="Tour des Flandres fédéral"
                  defaultValue={editableProject?.name ?? ""}
                  required
                />
              </Field>
              <Field label="Sigle calendrier">
                <input
                  className={fieldClassName}
                  name="shortName"
                  minLength={2}
                  maxLength={12}
                  placeholder="TFF"
                  defaultValue={editableProject?.shortName ?? ""}
                  required
                />
              </Field>
              <Field label="Rang de la course">
                <select
                  className={fieldClassName}
                  value={categoryCode}
                  onChange={(event) =>
                    setCategoryCode(
                      event.target.value as FederationRaceCategoryCode,
                    )
                  }
                >
                  {FEDERATION_RACE_CATEGORY_OPTIONS.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <NextSeasonCalendar
              gameYear={state.targetGameYear}
              calendar={state.calendar}
              calendarStatus={state.calendarStatus}
              startDay={startDay}
              startSlot={startSlot}
              stageCount={stages.length}
              onSelectDay={setStartDay}
            />

            <CostSummary
              cost={cost}
              availableBalance={state.availableBalance}
              reputation={state.viewerReputation}
            />

            <div className="grid gap-4 rounded-2xl border border-[#315B3E]/12 bg-[#F8FBF9] p-5 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Format">
                <select
                  className={fieldClassName}
                  value={raceFormat}
                  onChange={(event) =>
                    setFormat(event.target.value as FederationRaceFormat)
                  }
                >
                  <option value="one_day">Classique</option>
                  <option value="stage_race">Tour par étapes</option>
                </select>
              </Field>
              <Field label="Jour de départ">
                <input
                  className={fieldClassName}
                  type="number"
                  min={2}
                  max={gameSeasonDayCount(state.targetGameYear)}
                  value={startDay}
                  onChange={(event) => setStartDay(Number(event.target.value))}
                  required
                />
              </Field>
              <Field label="Vague de départ">
                <select
                  className={fieldClassName}
                  value={startSlot}
                  onChange={(event) =>
                    setStartSlot(event.target.value as FederationRaceDaySlot)
                  }
                >
                  <option value="early">14 h</option>
                  <option value="late">18 h</option>
                </select>
              </Field>
              <div className="rounded-xl bg-[var(--federation-soft,#E5F4ED)] px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[var(--federation-secondary,#278B70)]">
                  Programmation
                </p>
                <p className="mt-1 text-sm font-black text-[#183F37]">
                  {stages.length} étape{stages.length > 1 ? "s" : ""} · fin J
                  {getFederationRaceScheduledSlot({
                    startDay,
                    startSlot,
                    stageIndex: stages.length - 1,
                  }).dayNumber}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {stages.map((stage, stageIndex) => (
                <StageEditor
                  key={stageIndex}
                  stage={stage}
                  stageIndex={stageIndex}
                  startDay={startDay}
                  startSlot={startSlot}
                  canRemove={raceFormat === "stage_race" && stages.length > 2}
                  onChange={(next) =>
                    setStages((current) =>
                      current.map((item, index) =>
                        index === stageIndex ? next : item,
                      ),
                    )
                  }
                  onRemove={() =>
                    setStages((current) =>
                      current.filter((_, index) => index !== stageIndex),
                    )
                  }
                />
              ))}
            </div>

            {timeTrialError ? <ActionFeedback status="error" message={timeTrialError} /> : null}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap gap-3">
                {raceFormat === "stage_race" && stages.length < 8 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setStages((current) => [
                        ...current,
                        createDefaultStage(current.length + 1),
                      ])
                    }
                    className="min-h-11 rounded-xl border border-[var(--federation-secondary,#176951)]/25 bg-[var(--federation-soft,#E5F4ED)] px-4 text-sm font-black text-[var(--federation-secondary,#176951)]"
                  >
                    + Ajouter une étape
                  </button>
                ) : null}
                <p className="self-center text-xs font-bold text-[#60756E]">
                  8 étapes et 12 tronçons par étape au maximum.
                </p>
              </div>
              <button
                type="submit"
                disabled={
                  pending ||
                  Boolean(timeTrialError) ||
                  state.score.total < selectedCategoryThreshold ||
                  !scheduleAvailable
                }
                className="min-h-12 rounded-xl bg-[var(--federation-primary,#123F36)] px-6 text-sm font-black text-white disabled:cursor-not-allowed disabled:bg-[#9AA9A3]"
              >
                {pending
                  ? "Enregistrement…"
                  : state.score.total < selectedCategoryThreshold
                    ? `Indice ${selectedCategoryThreshold} requis pour ce rang`
                    : !scheduleAvailable
                      ? "Créneau indisponible"
                      : editableProject
                        ? "Mettre à jour le brouillon"
                        : "Enregistrer le brouillon"}
              </button>
            </div>
            {!timeTrialError && <ActionFeedback status={actionState.status} message={actionState.message} />}
          </form>
          {editableProject ? (
            <DraftSubmission
              countryCode={countryCode}
              project={editableProject}
              canAfford={canAfford}
              scheduleAvailable={savedScheduleAvailable}
              action={submitAction}
              actionState={submitState}
              pending={submitPending}
            />
          ) : null}
          </>
        ) : (
          <LockedCreationNotice state={state} gameYear={gameYear} />
        )}

        {state.managedRaces
          .filter((project) => project.id !== state.project?.id)
          .map((project) => (
            <ScheduledProject
              key={project.id}
              countryCode={countryCode}
              project={project}
              canCancel={state.canCancel}
              action={cancelAction}
              actionState={cancelState}
              pending={cancelPending}
            />
          ))}
      </div>
    </section>
  );
}

function NextSeasonCalendar({
  gameYear,
  calendar,
  calendarStatus,
  startDay,
  startSlot,
  stageCount,
  onSelectDay,
}: {
  gameYear: number;
  calendar: FederationRaceCalendarDay[];
  calendarStatus: FederationRaceCreationState["calendarStatus"];
  startDay: number;
  startSlot: FederationRaceDaySlot;
  stageCount: number;
  onSelectDay: (day: number) => void;
}) {
  return (
    <section className="rounded-2xl border border-[#315B3E]/12 bg-[#F8FBF9] p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.13em] text-[var(--federation-secondary,#278B70)]">
            Calendrier territorial · Saison {gameYear}
          </p>
          <h3 className="mt-1 text-lg font-black text-[#183F37]">
            Choisir un créneau cohérent
          </h3>
        </div>
        <p className="text-xs font-bold text-[#60756E]">
          J1 et journées de championnats réservées · 2 courses maximum par vague
        </p>
      </div>
      {calendarStatus === "ready" ? (
        <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-7 lg:grid-cols-14">
          {calendar.map((day) => {
            const slot = day[startSlot];
            const selected = day.dayNumber === startDay;
            const available = isScheduleAvailable(calendar, day.dayNumber, startSlot, stageCount);
            return (
              <button
                key={day.dayNumber}
                type="button"
                onClick={() => onSelectDay(day.dayNumber)}
                disabled={!available}
                title={day.forbiddenLabel ?? slot.labels.join(" · ")}
                className={`min-h-16 rounded-xl border px-2 py-2 text-left transition ${
                  selected
                    ? "border-[var(--federation-primary,#123F36)] bg-[var(--federation-primary,#123F36)] text-white"
                    : !available
                      ? "cursor-not-allowed border-[#C8D0CD] bg-[#E8ECEA] text-[#7D8985]"
                      : "border-[#315B3E]/12 bg-white text-[#183F37] hover:border-[var(--federation-secondary,#278B70)]"
                }`}
              >
                <span className="block text-xs font-black">J{day.dayNumber}</span>
                <span className="mt-1 block text-[9px] font-bold leading-3">
                  {day.forbiddenLabel ??
                    (slot.existingRaceCount
                      ? `${slot.existingRaceCount} course${slot.existingRaceCount > 1 ? "s" : ""}`
                      : slot.unavailable ? "Réservé" : "Libre")}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 rounded-xl bg-white px-4 py-3 text-sm font-bold text-[#60756E]">
          {calendarStatus === "pending"
            ? `Le calendrier S${gameYear} est en cours de préparation. Le serveur vérifiera le créneau au moment de l’enregistrement.`
            : "La disponibilité des créneaux est momentanément inaccessible. Réessayez dans quelques instants."}
        </p>
      )}
      {calendarStatus === "ready" && !isScheduleAvailable(calendar, startDay, startSlot, stageCount) ? (
        <p role="alert" className="mt-3 text-sm font-black text-[#A23D30]">
          Au moins une étape tombe sur une journée protégée ou une vague déjà complète.
        </p>
      ) : null}
    </section>
  );
}

function CostSummary({
  cost,
  availableBalance,
  reputation,
}: {
  cost: ReturnType<typeof getFederationRaceCost>;
  availableBalance: number;
  reputation: number;
}) {
  return (
    <section className="grid gap-3 sm:grid-cols-3">
      <CostCard label="Création ponctuelle" value={formatMoney(cost.creationMoney)} detail={`Solde fédéral libre · ${formatMoney(availableBalance)}`} insufficient={availableBalance < cost.creationMoney} />
      <CostCard label="Réputation minimale du président" value={formatNumber(cost.creationReputation)} detail={`Réputation actuelle · ${formatNumber(reputation)}`} insufficient={reputation < cost.creationReputation} />
      <CostCard label="Maintenance annuelle" value={formatMoney(cost.annualMaintenance)} detail="Débitée à partir de la deuxième édition" />
    </section>
  );
}

function CostCard({ label, value, detail, insufficient = false }: { label: string; value: string; detail: string; insufficient?: boolean }) {
  return (
    <article className={`rounded-2xl border p-4 ${insufficient ? "border-[#B54A3A]/30 bg-[#FBE9E5]" : "border-[#315B3E]/12 bg-[#F8FBF9]"}`}>
      <p className="text-[10px] font-black uppercase tracking-[0.11em] text-[#60756E]">{label}</p>
      <p className="mt-2 text-xl font-black text-[#183F37]">{value}</p>
      <p className={`mt-1 text-xs font-bold ${insufficient ? "text-[#A23D30]" : "text-[#60756E]"}`}>{detail}</p>
    </article>
  );
}

function DraftSubmission({
  countryCode,
  project,
  canAfford,
  scheduleAvailable,
  action,
  actionState,
  pending,
}: {
  countryCode: string;
  project: NonNullable<FederationRaceCreationState["project"]>;
  canAfford: boolean;
  scheduleAvailable: boolean;
  action: (payload: FormData) => void;
  actionState: { status: "idle" | "success" | "error"; message: string };
  pending: boolean;
}) {
  return (
    <section className="rounded-2xl border border-[#D5AC18]/30 bg-[#FFF9DE] p-5">
      <p className="text-[10px] font-black uppercase tracking-[0.13em] text-[#806700]">
        {project.decisionError === "schedule_unavailable" ? "Créneau à revoir" : project.status === "rejected" ? "Projet refusé · brouillon rouvert" : "Brouillon enregistré"}
      </p>
      <h3 className="mt-1 text-lg font-black text-[#3F360D]">Dernière validation avant consultation</h3>
      <p className="mt-2 text-sm font-semibold leading-6 text-[#65571C]">
        Le vote de 24 h réserve {formatMoney(project.cost.creationMoney)} pour le brouillon enregistré. Cette somme est rendue en cas de refus ou si la programmation devient impossible. La réputation sert de seuil d’accès.
      </p>
      <p className="mt-1 text-sm font-semibold leading-6 text-[#65571C]">
        Maintenance prévue à partir de la deuxième édition · {formatMoney(project.cost.annualMaintenance)} par saison.
      </p>
      <form action={action} className="mt-4 flex flex-wrap items-center gap-3">
        <input type="hidden" name="countryCode" value={countryCode} />
        <input type="hidden" name="projectId" value={project.id} />
        <button type="submit" disabled={pending || !canAfford || !scheduleAvailable} className="min-h-11 rounded-xl bg-[#806700] px-5 text-sm font-black text-white disabled:cursor-not-allowed disabled:bg-[#A9A280]">
          {pending ? "Ouverture du vote…" : !scheduleAvailable ? "Créneau du brouillon indisponible" : canAfford ? "Soumettre au vote pendant 24 h" : "Ressources insuffisantes"}
        </button>
        <span className="text-xs font-bold text-[#65571C]">Le président vote automatiquement pour.</span>
      </form>
      <ActionFeedback status={actionState.status} message={actionState.message} />
    </section>
  );
}

function VotingProject({
  countryCode,
  project,
  canVote,
  action,
  actionState,
  pending,
}: {
  countryCode: string;
  project: NonNullable<FederationRaceCreationState["project"]>;
  canVote: boolean;
  action: (payload: FormData) => void;
  actionState: { status: "idle" | "success" | "error"; message: string };
  pending: boolean;
}) {
  const cast = project.approveVotes + project.rejectVotes;
  return (
    <article className="rounded-2xl border border-[#4777B8]/25 bg-[#EDF4FC] p-5 sm:p-6">
      <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#315F9B]">Vote fédéral en cours</p>
      <h3 className="mt-2 text-2xl font-black text-[#183F37]">{project.name}</h3>
      <p className="mt-2 text-sm font-semibold text-[#526C87]">
        Clôture {project.voteClosesAt ? formatDateTime(project.voteClosesAt) : "dans 24 h"} · {cast}/{project.electorateCount} voix exprimées · {project.approveVotes} pour · {project.rejectVotes} contre.
      </p>
      {canVote ? (
        <form action={action} className="mt-4 flex flex-wrap gap-3">
          <input type="hidden" name="countryCode" value={countryCode} />
          <input type="hidden" name="projectId" value={project.id} />
          <button name="choice" value="approve" disabled={pending} className={`min-h-11 rounded-xl px-5 text-sm font-black ${project.viewerVote === "approve" ? "bg-[#176951] text-white" : "border border-[#176951]/25 bg-white text-[#176951]"}`}>Approuver</button>
          <button name="choice" value="reject" disabled={pending} className={`min-h-11 rounded-xl px-5 text-sm font-black ${project.viewerVote === "reject" ? "bg-[#A23D30] text-white" : "border border-[#A23D30]/25 bg-white text-[#A23D30]"}`}>Refuser</button>
        </form>
      ) : null}
      <ActionFeedback status={actionState.status} message={actionState.message} />
    </article>
  );
}

function ScoreBreakdown({
  state,
}: {
  state: FederationRaceCreationState;
}) {
  const { organizationPrestige, organizationPrestigeBonus } = state.score;
  const hasOrganizationBonus = organizationPrestige !== undefined && organizationPrestigeBonus !== undefined;
  const items = [
    {
      label: "Classement national",
      value: `+${state.score.rankingPoints}`,
      detail: state.score.nationRank ? `Rang #${state.score.nationRank}` : "Non classée",
    },
    {
      label: "Objectifs validés",
      value: `+${state.score.objectivePoints}`,
      detail: `${state.score.completedObjectiveCount}/5 objectifs`,
    },
    {
      label: "Courses hors niveau local",
      value: state.score.calendarPenalty ? `−${state.score.calendarPenalty}` : "0",
      detail: state.score.existingRaceCount === 1
        ? "1 course du pays"
        : `${state.score.existingRaceCount} courses du pays`,
    },
    ...(hasOrganizationBonus ? [{
      label: "Prestige d’organisation",
      value: `+${organizationPrestigeBonus}`,
      detail: `${organizationPrestige}/200`,
    }] : []),
    {
      label: "Bureau d’organisation",
      value: `Niv. ${state.officeLevel}`,
      detail: state.officeLevel >= 1 ? "Prérequis acquis" : "Niveau 1 requis",
    },
  ];
  return (
    <div>
      <div className={`grid gap-3 sm:grid-cols-2 ${hasOrganizationBonus ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
        {items.map((item) => (
          <article
            key={item.label}
            className="rounded-2xl border border-[#315B3E]/12 bg-[#F8FBF9] p-4"
          >
            <p className="text-[10px] font-black uppercase tracking-[0.11em] text-[#60756E]">
              {item.label}
            </p>
            <p className="mt-2 text-2xl font-black text-[#183F37]">
              {item.value}
            </p>
            <p className="mt-1 text-xs font-bold text-[var(--federation-secondary,#278B70)]">{item.detail}</p>
          </article>
        ))}
      </div>
      <p className="mt-3 text-xs font-semibold leading-5 text-[#60756E]">
        Le classement rapporte jusqu’à 40 points et chaque objectif validé ajoute 15 points.
        {" "}Chaque course hors niveau local retire {state.score.calendarPenaltyPerRace} points.
        {hasOrganizationBonus ? <>{" "}Le prestige d’organisation ajoute 1 point par tranche de 20, jusqu’à 10 points.</> : null}
        {" "}{state.score.threshold === state.score.continentalThreshold
          ? <>Seuil de {state.score.threshold} points pour les trois rangs.</>
          : <>Seuil de {state.score.threshold} points pour les rangs régional et national, et de {state.score.continentalThreshold} pour le rang continental.</>}
        {" "}Une seule homologation par fédération et par saison.
      </p>
      {hasOrganizationBonus ? (
        <details className="mt-3 rounded-xl border border-[#315B3E]/12 bg-[#F8FBF9] px-4 py-3 text-xs leading-5 text-[#45645A]">
          <summary className="cursor-pointer font-bold text-[#183F37]">Comment gagner du prestige d’organisation ?</summary>
          <div className="mt-2 space-y-1">
            <p>Après la fin d’une course du pays, chaque étape terminée rapporte 10 points en Élite, 6 en Mondiale et 3 en Continentale.</p>
            <p>L’accueil officiel d’une compétition internationale rapporte aussi du prestige. Le gain dépend de l’événement et de la part de ses épreuves menées à terme.</p>
            <p>Le total cumule la saison en cours et les quatre précédentes, avec un plafond de 200 points.</p>
          </div>
        </details>
      ) : null}
    </div>
  );
}

function LockedCreationNotice({
  state,
  gameYear,
}: {
  state: FederationRaceCreationState;
  gameYear: number;
}) {
  const unavailableReason = gameYear < FEDERATION_RACE_CREATION_START_GAME_YEAR
    ? "La création de courses est indisponible pour cette saison."
    : !state.voteDeadline ? "Les conditions de dépôt sont temporairement indisponibles." : null;
  const blockers = [
    state.officeLevel < 1 ? "Bureau d’organisation de niveau 1 requis." : null,
    state.voteWindowOpen ? null : "La période de dépôt est fermée.",
    state.score.eligible ? null : `Indice d’homologation de ${state.score.threshold} points requis.`,
    state.project?.status === "cancelled" ? "Un projet a déjà été engagé cette saison." : null,
  ].filter((blocker): blocker is string => blocker !== null);
  return (
    <div className="rounded-2xl border border-[#D5AC18]/30 bg-[#FFF9DE] p-5">
      <p className="font-black text-[#4A3A00]">
        {unavailableReason ?? (state.viewerIsPresident
          ? "Dépôt du projet indisponible"
          : "Dépôt réservé à la présidence de la fédération.")}
      </p>
      {!unavailableReason && blockers.length > 0 ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm font-bold text-[#4A3A00]">
          {blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

function ScheduledProject({
  countryCode,
  project,
  canCancel,
  action,
  actionState,
  pending,
}: {
  countryCode: string;
  project: NonNullable<FederationRaceCreationState["project"]>;
  canCancel: boolean;
  action: (payload: FormData) => void;
  actionState: { status: "idle" | "success" | "error"; message: string };
  pending: boolean;
}) {
  const category = FEDERATION_RACE_CATEGORY_OPTIONS.find(
    (option) => option.code === project.categoryCode,
  );
  return (
    <article className="rounded-2xl border border-[var(--federation-secondary,#278B70)]/35 bg-[var(--federation-soft,#E5F4ED)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--federation-secondary,#278B70)]">
            Course homologuée · Saison {project.activationGameYear}
          </p>
          <h3 className="mt-2 text-2xl font-black text-[#183F37]">
            {project.name} <span className="text-[#60756E]">({project.shortName})</span>
          </h3>
          <p className="mt-2 text-sm font-semibold text-[#60756E]">
            {project.raceFormat === "one_day" ? "Classique" : "Tour"} · {category?.label ?? project.categoryCode} · départ J{project.startDay} à {project.startSlot === "early" ? "14 h" : "18 h"}
          </p>
        </div>
        <span className="rounded-full bg-[var(--federation-secondary,#176951)] px-3 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-white">
          {project.status === "active" ? "Permanente" : "Programmée"}
        </span>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {project.stages.map((stage, index) => {
          const slot = getFederationRaceScheduledSlot({
            startDay: project.startDay,
            startSlot: project.startSlot,
            stageIndex: index,
          });
          return (
            <div key={`${stage.name}-${index}`} className="rounded-xl bg-white/75 p-4">
              <p className="text-xs font-black text-[#183F37]">{stage.name}</p>
              <p className="mt-1 text-[11px] font-bold text-[#60756E]">
                J{slot.dayNumber} · {slot.daySlot === "early" ? "14 h" : "18 h"} · {formatDistance(getFederationRaceStageDistance(stage))}
              </p>
            </div>
          );
        })}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#315B3E]/10 pt-4">
        <p className="text-xs font-bold text-[#60756E]">
          Maintenance : {formatMoney(project.cost.annualMaintenance)} par saison. La course est reconduite automatiquement.
        </p>
        {canCancel ? (
          <form action={action}>
            <input type="hidden" name="countryCode" value={countryCode} />
            <input type="hidden" name="projectId" value={project.id} />
            <button type="submit" disabled={pending} className="min-h-10 rounded-xl border border-[#A23D30]/25 bg-white px-4 text-xs font-black text-[#A23D30] disabled:opacity-50">
              {pending ? "Annulation…" : "Annuler les prochaines éditions"}
            </button>
          </form>
        ) : null}
      </div>
      <ActionFeedback status={actionState.status} message={actionState.message} />
    </article>
  );
}

function StageEditor({
  stage,
  stageIndex,
  startDay,
  startSlot,
  canRemove,
  onChange,
  onRemove,
}: {
  stage: FederationRaceStageBlueprint;
  stageIndex: number;
  startDay: number;
  startSlot: FederationRaceDaySlot;
  canRemove: boolean;
  onChange: (stage: FederationRaceStageBlueprint) => void;
  onRemove: () => void;
}) {
  const schedule = getFederationRaceScheduledSlot({
    startDay,
    startSlot,
    stageIndex,
  });
  const updateSegment = (
    segmentIndex: number,
    patch: Partial<FederationRaceStageBlueprint["segments"][number]>,
  ) => {
    onChange({
      ...stage,
      segments: stage.segments.map((segment, index) =>
        index === segmentIndex ? { ...segment, ...patch } : segment,
      ),
    });
  };

  return (
    <article className="rounded-2xl border border-[#315B3E]/14 bg-[#F8FBF9] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.13em] text-[var(--federation-secondary,#278B70)]">
            Étape {stageIndex + 1} · J{schedule.dayNumber} · {schedule.daySlot === "early" ? "14 h" : "18 h"}
          </p>
          <p className="mt-1 text-sm font-black text-[#183F37]">
            {formatDistance(getFederationRaceStageDistance(stage))}
          </p>
        </div>
        {canRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="rounded-lg border border-[#B54A3A]/20 bg-white px-3 py-2 text-xs font-black text-[#B54A3A]"
          >
            Retirer l’étape
          </button>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <Field label="Nom de l’étape">
          <input
            className={fieldClassName}
            value={stage.name}
            minLength={3}
            maxLength={80}
            onChange={(event) => onChange({ ...stage, name: event.target.value })}
            required
          />
        </Field>
        <Field label="Type d’étape">
          <select
            className={fieldClassName}
            value={stage.stageType}
            onChange={(event) => {
              const stageType = event.target.value as FederationRaceStageType;
              onChange({
                ...stage,
                stageType,
                profileType:
                  stageType === "road"
                    ? stage.profileType === "time_trial"
                      ? "hilly"
                      : stage.profileType
                    : "time_trial",
              });
            }}
          >
            {STAGE_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Profil officiel">
          <select
            className={fieldClassName}
            value={stage.profileType}
            onChange={(event) =>
              onChange({
                ...stage,
                profileType: event.target.value as FederationRaceProfileType,
              })
            }
            disabled={stage.stageType !== "road"}
          >
            {PROFILE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="mt-5 space-y-2">
        <div className="hidden grid-cols-[70px_minmax(92px,1fr)_minmax(100px,1fr)_minmax(100px,1fr)_90px_42px] gap-2 px-2 text-[9px] font-black uppercase tracking-[0.1em] text-[#60756E] lg:grid">
          <span>Tronçon</span><span>Longueur</span><span>Relief</span><span>Surface</span><span>Pente</span><span />
        </div>
        {stage.segments.map((segment, segmentIndex) => (
          <div
            key={segmentIndex}
            className="grid gap-2 rounded-xl border border-[#315B3E]/10 bg-white p-3 sm:grid-cols-2 lg:grid-cols-[70px_minmax(92px,1fr)_minmax(100px,1fr)_minmax(100px,1fr)_90px_42px] lg:items-center"
          >
            <span className="text-xs font-black text-[var(--federation-secondary,#278B70)]">
              #{segmentIndex + 1}
            </span>
            <input
              aria-label={`Longueur du tronçon ${segmentIndex + 1}`}
              className={fieldClassName}
              type="number"
              min={2}
              max={250}
              step={0.1}
              value={segment.distanceKm}
              onChange={(event) =>
                updateSegment(segmentIndex, {
                  distanceKm: Number(event.target.value),
                })
              }
              required
            />
            <select
              aria-label={`Relief du tronçon ${segmentIndex + 1}`}
              className={fieldClassName}
              value={segment.terrainType}
              onChange={(event) => {
                const terrainType = event.target.value as FederationRaceTerrainType;
                updateSegment(segmentIndex, {
                  terrainType,
                  averageGradientPct:
                    terrainType === "flat" ? 0 : terrainType === "climb" ? 4 : -3,
                });
              }}
            >
              {TERRAIN_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              aria-label={`Surface du tronçon ${segmentIndex + 1}`}
              className={fieldClassName}
              value={segment.surfaceType}
              onChange={(event) =>
                updateSegment(segmentIndex, {
                  surfaceType: event.target.value as FederationRaceSurfaceType,
                })
              }
            >
              <option value="asphalt">Asphalte</option>
              <option value="cobbles">Pavés</option>
            </select>
            <input
              aria-label={`Pente du tronçon ${segmentIndex + 1}`}
              className={fieldClassName}
              type="number"
              min={-30}
              max={30}
              step={0.1}
              value={segment.averageGradientPct}
              disabled={segment.terrainType === "flat"}
              onChange={(event) =>
                updateSegment(segmentIndex, {
                  averageGradientPct: Number(event.target.value),
                })
              }
              required
            />
            <button
              type="button"
              aria-label={`Supprimer le tronçon ${segmentIndex + 1}`}
              disabled={stage.segments.length === 1}
              onClick={() =>
                onChange({
                  ...stage,
                  segments: stage.segments.filter((_, index) => index !== segmentIndex),
                })
              }
              className="h-10 rounded-lg text-lg font-black text-[#B54A3A] disabled:text-[#AAB5B1]"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      {stage.segments.length < 12 ? (
        <button
          type="button"
          onClick={() =>
            onChange({
              ...stage,
              segments: [...stage.segments, createDefaultSegment()],
            })
          }
          className="mt-3 rounded-lg border border-[var(--federation-secondary,#176951)]/20 bg-white px-3 py-2 text-xs font-black text-[var(--federation-secondary,#176951)]"
        >
          + Ajouter un tronçon
        </button>
      ) : null}
    </article>
  );
}

function Field({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-2 block text-[10px] font-black uppercase tracking-[0.11em] text-[#60756E]">
        {label}
      </span>
      {children}
    </label>
  );
}

function ActionFeedback({
  status,
  message,
}: {
  status: "idle" | "success" | "error";
  message: string;
}) {
  if (status === "idle" || !message) return null;
  return (
    <p
      role={status === "error" ? "alert" : "status"}
      className={`rounded-xl px-4 py-3 text-sm font-bold ${
        status === "success"
          ? "bg-[var(--federation-soft,#E5F4ED)] text-[var(--federation-secondary,#176951)]"
          : "bg-[#FBE9E5] text-[#9B392C]"
      }`}
    >
      {message}
    </p>
  );
}

function createDefaultStage(index: number): FederationRaceStageBlueprint {
  return {
    name: `Étape ${index}`,
    stageType: "road",
    profileType: "hilly",
    segments: [
      {
        distanceKm: 70,
        terrainType: "flat",
        surfaceType: "asphalt",
        averageGradientPct: 0,
      },
      {
        distanceKm: 35,
        terrainType: "climb",
        surfaceType: "asphalt",
        averageGradientPct: 4,
      },
      {
        distanceKm: 45,
        terrainType: "descent",
        surfaceType: "asphalt",
        averageGradientPct: -3,
      },
    ],
  };
}

function createDefaultSegment(): FederationRaceStageBlueprint["segments"][number] {
  return {
    distanceKm: 20,
    terrainType: "flat",
    surfaceType: "asphalt",
    averageGradientPct: 0,
  };
}

function formatDistance(distance: number): string {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(distance)} km`;
}

function formatMoney(amount: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatNumber(amount: number): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(amount);
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Paris",
  }).format(new Date(value));
}

function isScheduleAvailable(
  calendar: FederationRaceCalendarDay[],
  startDay: number,
  startSlot: FederationRaceDaySlot,
  stageCount: number,
): boolean {
  if (!calendar.length || startDay < 2 || stageCount < 1) return false;
  return Array.from({ length: stageCount }, (_, stageIndex) =>
    getFederationRaceScheduledSlot({ startDay, startSlot, stageIndex }),
  ).every((schedule) => {
    const day = calendar.find((item) => item.dayNumber === schedule.dayNumber);
    return Boolean(day && !day[schedule.daySlot].unavailable);
  });
}
