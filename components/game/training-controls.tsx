"use client";

import {
  Children,
  Fragment,
  createContext,
  useActionState,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useFormStatus } from "react-dom";
import { useManagementDraft, useUnsavedManagementChanges } from "@/components/game/use-management-draft";
import { isDraftRecord } from "@/lib/game/management-drafts";

import {
  saveRiderTrainingPlansAction,
  saveTeamTrainingSettingsAction,
} from "@/app/jeu/entrainement/actions";
import { TrainingDomainGainBreakdown } from "@/components/game/training-domain-gain-breakdown";
import { TrainingIntensityPresets } from "@/components/game/training-intensity-presets";
import {
  TRAINING_DOMAINS,
  getTrainingDomainChoiceLabel,
  getTrainingFormDelta,
  isTrainingDomain,
  type TrainingDomain,
} from "@/lib/game/training";
import {
  countTrainingPlansByTrainer,
  getChangedTrainingPlanIds,
  normalizeTrainingPlanTrainers,
  type TrainingPlanDraft,
} from "@/lib/game/training-plan-drafts";
import {
  INITIAL_TRAINING_PLANS_SAVE_STATE,
  acknowledgeTrainingPlansSave,
  createTrainingPlansEditorState,
  rebaseTrainingPlansEditorState,
  type TrainingPlansSaveState,
} from "@/lib/game/training-plan-save-state";
import { TRAINER_NATIONALITY_BONUS_PERCENTAGE } from "@/lib/game/training";
import { sortRosterItems, type RosterSortDirection } from "@/lib/game/roster-sort";
import {
  TRAINING_ROSTER_SORT_OPTIONS,
  getDefaultTrainingRosterSortDirection,
  getTrainingRosterSortValue,
  type TrainingRosterSortKey,
  type TrainingRosterSortRider,
} from "@/lib/game/training-roster-sort";
import type { TeamTrainer } from "@/services/team-training";

export type { TrainingRosterSortRider } from "@/lib/game/training-roster-sort";

type TrainingPlanPatch = Partial<Omit<TrainingPlanDraft, "riderId">>;

type TrainingPlansEditorContextValue = {
  plansByRiderId: Record<string, TrainingPlanDraft>;
  baselineByRiderId: Record<string, TrainingPlanDraft>;
  trainerAssignmentCounts: Record<string, number>;
  failureByRiderId: Record<string, string>;
  updatePlan: (riderId: string, patch: TrainingPlanPatch) => void;
};

const TrainingPlansEditorContext =
  createContext<TrainingPlansEditorContextValue | null>(null);

const TRAINING_SECTOR_LABELS: Record<TrainingDomain, string> = {
  climber: "Montagne · Grimpeur",
  puncheur: "Vallons · Puncheur",
  stage_racer: "Coureur de tour",
  northern_classics: "Pavés · Classiques du Nord",
  rouleur: "Plaine et chrono · Rouleur",
  breakaway: "Baroudeur",
  sprinter: "Sprint · Sprinteur",
};

export function TrainingRosterList({
  riders,
  children,
  initialUnscheduledOnly = false,
}: {
  riders: TrainingRosterSortRider[];
  children: ReactNode;
  initialUnscheduledOnly?: boolean;
}) {
  useEffect(() => {
    // The roster can arrive after route navigation. Older alerts targeted the
    // domain selector, which sits below the rider's name on narrow screens.
    let frame: number | undefined;
    function revealRider() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      const match = /^#training-(?:rider|domain)-(.+)$/.exec(window.location.hash);
      if (!match) return;
      frame = requestAnimationFrame(() => {
        const card = document.getElementById(`training-rider-${match[1]}`);
        if (!card) return;
        card.focus({ preventScroll: true });
        card.scrollIntoView({ block: "start", behavior: "instant" });
      });
    }
    revealRider();
    window.addEventListener("hashchange", revealRider);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", revealRider);
    };
  }, []);

  const [sortKey, setSortKey] = useState<TrainingRosterSortKey>("default");
  const [sortDirection, setSortDirection] = useState<RosterSortDirection>("asc");
  const [unscheduledOnly, setUnscheduledOnly] = useState(initialUnscheduledOnly);
  const [sector, setSector] = useState<TrainingDomain | "">("");
  const editor = useContext(TrainingPlansEditorContext);
  const sortValues = useMemo(
    () => new Map(riders.map((rider) => [rider.id, getTrainingRosterSortValue(rider, sortKey)])),
    [riders, sortKey],
  );
  const childRows = Children.toArray(children);
  const rows = riders.map((rider, index) => ({
    rider,
    child: childRows[index] ?? null,
  }));
  const filteredRows = unscheduledOnly || sector
    ? rows.filter(({ rider }) => {
        const savedPlan = editor?.baselineByRiderId[rider.id];
        return unscheduledOnly
          ? (savedPlan?.intensity ?? rider.intensity) === 0
          : savedPlan?.domain === sector && savedPlan.intensity > 0;
      })
    : rows;
  const sortedRows =
    sortKey === "default"
      ? filteredRows
      : sortRosterItems({
          items: filteredRows,
          direction: sortDirection,
          getValue: ({ rider }) => sortValues.get(rider.id) ?? null,
          getTieBreaker: ({ rider }) =>
            `${rider.lastName} ${rider.firstName} ${rider.id}`,
        });
  const sortDirectionLabel = sortDirection === "asc" ? "Ordre croissant" : "Ordre décroissant";
  const sortHint = sortKey === "default" ? "Ordre habituel de la page Effectif." : sortDirectionLabel;

  return (
    <div className="mt-5">
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-[#315B3E]/12 bg-white px-4 py-3 shadow-[0_8px_24px_rgba(19,60,46,0.05)]">
        <div className="flex w-full min-w-0 items-end gap-2 sm:w-auto">
          <label className="grid min-w-0 flex-1 gap-1">
            <span className="shrink-0 text-[10px] font-black uppercase tracking-[0.14em] text-[#60756E]">
              Trier par
            </span>
            <select
              aria-label="Trier par"
              value={sortKey}
              onChange={(event) => {
                const nextKey = event.target.value as TrainingRosterSortKey;
                setSortKey(nextKey);
                setSortDirection(getDefaultTrainingRosterSortDirection(nextKey));
              }}
              className="min-h-10 w-full min-w-0 max-w-full rounded-xl border border-[#315B3E]/15 bg-[#F7FAF8] px-3 text-xs font-black text-[#183F37] outline-none transition focus:border-[#278B70] focus:ring-2 focus:ring-[#278B70]/15 sm:min-w-52"
            >
              {TRAINING_ROSTER_SORT_OPTIONS.map((option) => (
                <option key={option.key} value={option.key}>{option.label}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={sortKey === "default"}
            onClick={() => setSortDirection((current) => current === "asc" ? "desc" : "asc")}
            aria-label={sortDirection === "asc" ? "Trier par ordre décroissant" : "Trier par ordre croissant"}
            title={sortDirectionLabel}
            className="grid min-h-10 min-w-10 shrink-0 place-items-center rounded-xl border border-[#315B3E]/15 bg-[#F7FAF8] text-base font-black text-[#315B3E] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278B70]/30 disabled:opacity-40"
          >
            <span aria-hidden="true">{sortDirection === "asc" ? "↑" : "↓"}</span>
          </button>
        </div>
        <label className="grid w-full min-w-0 gap-1 sm:w-auto">
          <span className="shrink-0 text-[10px] font-black uppercase tracking-[0.14em] text-[#60756E]">
            Secteur d’entraînement
          </span>
          <select
            value={sector}
            onChange={(event) => {
              const domain = event.target.value;
              setSector(isTrainingDomain(domain) ? domain : "");
              if (domain) setUnscheduledOnly(false);
            }}
            className="min-h-10 w-full min-w-0 max-w-full rounded-xl border border-[#315B3E]/15 bg-[#F7FAF8] px-3 text-xs font-black text-[#183F37] outline-none transition focus:border-[#278B70] focus:ring-2 focus:ring-[#278B70]/15"
          >
            <option value="">Tous les secteurs</option>
            {TRAINING_DOMAINS.map((domain) => (
              <option key={domain} value={domain}>{TRAINING_SECTOR_LABELS[domain]}</option>
            ))}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-xs font-bold text-[#315B3E]">
          <input
            type="checkbox"
            checked={unscheduledOnly}
            onChange={(event) => {
              setUnscheduledOnly(event.target.checked);
              if (event.target.checked) setSector("");
            }}
            className="h-4 w-4 accent-[#176951]"
          />
          Sans entraînement programmé
        </label>
        <p className="w-full text-[10px] font-bold text-[#60756E]">
          {sortHint}
        </p>
      </div>

      <div className="space-y-4">
        {(unscheduledOnly || sector) && !sortedRows.length ? (
          <p className="rounded-2xl bg-white p-5 text-sm font-bold text-[#176951]">
            {unscheduledOnly
              ? "Aucun coureur sans entraînement programmé."
              : "Aucun coureur dans ce secteur d’entraînement."}
          </p>
        ) : null}
        {sortedRows.map(({ rider, child }) => (
          <Fragment key={rider.id}>{child}</Fragment>
        ))}
      </div>
    </div>
  );
}

export function TrainingPlansEditor({
  initialPlans,
  children,
  draftScope,
  draftRevision = "",
  trainerIds,
}: {
  initialPlans: TrainingPlanDraft[];
  children: ReactNode;
  draftScope?: string;
  draftRevision?: string;
  trainerIds?: string[];
}) {
  const normalizedInitialPlans = useMemo(
    () => normalizeTrainingPlanTrainers(initialPlans, trainerIds),
    [initialPlans, trainerIds],
  );
  const serverRevision = JSON.stringify({ plans: normalizedInitialPlans, revision: draftRevision });
  const [editorState, setEditorState] = useState(
    () => createTrainingPlansEditorState(normalizedInitialPlans, serverRevision),
  );
  if (editorState.serverRevision !== serverRevision) {
    setEditorState(rebaseTrainingPlansEditorState(editorState, normalizedInitialPlans, serverRevision, trainerIds));
  }
  const [saveState, formAction, pending] = useActionState<TrainingPlansSaveState, FormData>(
    async (previous, formData) => {
      let result: TrainingPlansSaveState;
      try {
        result = await saveRiderTrainingPlansAction(previous, formData);
      } catch {
        return {
          status: "error", message: "La validation n’a pas pu être confirmée. Vos réglages sont conservés : réessayez après avoir vérifié votre connexion.",
          savedPlans: [], failures: [],
        };
      }
      setEditorState((current) => acknowledgeTrainingPlansSave(current, result));
      return result;
    },
    INITIAL_TRAINING_PLANS_SAVE_STATE,
  );
  const { plansByRiderId, baselineByRiderId } = editorState;
  const currentPlans = useMemo(
    () =>
      normalizedInitialPlans.map(
        (initialPlan) => plansByRiderId[initialPlan.riderId] ?? initialPlan,
      ),
    [normalizedInitialPlans, plansByRiderId],
  );
  const changedRiderIds = useMemo(
    () => getChangedTrainingPlanIds(Object.values(baselineByRiderId), currentPlans),
    [currentPlans, baselineByRiderId],
  );
  const changedRiderIdSet = useMemo(
    () => new Set(changedRiderIds),
    [changedRiderIds],
  );
  const changedPlans = useMemo(
    () => currentPlans.filter((plan) => changedRiderIdSet.has(plan.riderId)),
    [changedRiderIdSet, currentPlans],
  );
  const trainerAssignmentCounts = useMemo(
    () => countTrainingPlansByTrainer(currentPlans),
    [currentPlans],
  );
  const updatePlan = useCallback(
    (riderId: string, patch: TrainingPlanPatch) => {
      setEditorState((current) => {
        const plan = current.plansByRiderId[riderId];
        if (!plan) return current;
        return {
          ...current,
          plansByRiderId: { ...current.plansByRiderId, [riderId]: { ...plan, ...patch } },
        };
      });
    },
    [],
  );
  const failureByRiderId = useMemo(
    () => Object.fromEntries(saveState.failures.map((failure) => [failure.riderId, failure.message])),
    [saveState.failures],
  );
  const editorContext = useMemo(
    () => ({ plansByRiderId, baselineByRiderId, trainerAssignmentCounts, failureByRiderId, updatePlan }),
    [plansByRiderId, baselineByRiderId, trainerAssignmentCounts, failureByRiderId, updatePlan],
  );
  const draft = useManagementDraft({
    scope: draftScope,
    baseline: JSON.stringify({ initialPlans: Object.values(baselineByRiderId), revision: draftRevision }),
    value: currentPlans,
    dirty: changedPlans.length > 0,
    restore(value) {
      if (!Array.isArray(value) || value.length !== normalizedInitialPlans.length) return false;
      const seen = new Set<string>();
      for (const plan of value) {
        if (!isDraftRecord(plan) || typeof plan.riderId !== "string" || !Object.hasOwn(baselineByRiderId, plan.riderId) || seen.has(plan.riderId) ||
            !Number.isInteger(plan.intensity) || Number(plan.intensity) < 0 || Number(plan.intensity) > 100 ||
            typeof plan.domain !== "string" || !isTrainingDomain(plan.domain) || !(plan.trainerContractId === null || typeof plan.trainerContractId === "string")) return false;
        seen.add(plan.riderId);
      }
      const restored = normalizeTrainingPlanTrainers(value as TrainingPlanDraft[], trainerIds);
      setEditorState((current) => ({ ...current, plansByRiderId: Object.fromEntries(restored.map((plan) => [plan.riderId, plan])) }));
      return true;
    },
  });

  return (
    <TrainingPlansEditorContext.Provider value={editorContext}>
      <form
        action={formAction}
        autoComplete="off"
        data-tutorial-id="training-plan-save"
      >
        {draft.recovery}
        <TrainingPlansSaveFeedback state={saveState} />
        <input
          type="hidden"
          name="plans"
          value={JSON.stringify(changedPlans)}
        />
        {children}

        {changedPlans.length > 0 ? (
          <>
            <div aria-hidden="true" className="h-28 sm:h-24" />
            <div className="mobile-dock-clearance fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[80] mx-auto max-w-3xl sm:inset-x-6">
              <div className="flex flex-col gap-3 rounded-[1.35rem] border border-white/20 bg-[#0B302B]/95 p-3 text-white shadow-[0_22px_65px_rgba(7,26,23,0.38)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:p-4">
                <div className="flex min-w-0 items-center gap-3 px-1">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F2C94C] text-sm font-black text-[#0B302B]">
                    {changedPlans.length}
                  </span>
                  <div className="min-w-0" aria-live="polite">
                    <p className="text-sm font-black">
                      {changedPlans.length === 1
                        ? "1 programme modifié"
                        : `${changedPlans.length} programmes modifiés`}
                    </p>
                    <p className="text-[11px] font-semibold text-[#CDE2DA]">
                      Continuez vos réglages ou validez-les en une fois.
                    </p>
                  </div>
                </div>
                <div className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-2 sm:flex">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => { draft.discard(); setEditorState((current) => ({ ...current, plansByRiderId: { ...current.baselineByRiderId } })); }}
                    className="min-h-11 rounded-xl px-3 text-xs font-black uppercase tracking-[0.08em] text-[#CDE2DA] transition hover:bg-white/10 hover:text-white"
                  >
                    Annuler
                  </button>
                  <TrainingPlansSubmitButton count={changedPlans.length} />
                </div>
              </div>
            </div>
          </>
        ) : null}
      </form>
    </TrainingPlansEditorContext.Provider>
  );
}

export function TrainingPlansSaveFeedback({ state }: { state: TrainingPlansSaveState }) {
  if (state.status === "idle" || !state.message) return null;
  const hasFailures = state.status === "error" || state.status === "partial";
  return <div
    role={hasFailures ? "alert" : "status"}
    aria-live="polite"
    className={`my-4 rounded-2xl border p-4 text-sm font-bold ${hasFailures ? "border-[#D9A247]/35 bg-[#FFF8E5] text-[#71580A]" : "border-[#278B70]/25 bg-[#EAF7EE] text-[#176951]"}`}
  >
    <p>{state.message}</p>
    {state.savedPlans.length ? <p className="mt-1 text-xs">{state.savedPlans.length} programme{state.savedPlans.length > 1 ? "s" : ""} enregistré{state.savedPlans.length > 1 ? "s" : ""}.</p> : null}
    {state.failures.length ? <p className="mt-1 text-xs">{state.failures.length} programme{state.failures.length > 1 ? "s" : ""} à corriger. Les réglages refusés restent dans les fiches concernées ; les autres sont conservés.</p> : null}
  </div>;
}

export function TrainingThresholdForm({ minimumForm }: { minimumForm: number }) {
  const [value, setValue] = useState(minimumForm);
  useUnsavedManagementChanges(value !== minimumForm);

  return (
    <form
      action={saveTeamTrainingSettingsAction}
      className="grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
    >
      <label className="block">
        <span className="flex items-center justify-between gap-3 text-xs font-black uppercase tracking-[0.14em] text-[#9BE0BC]">
          Forme minimale pour s’entraîner
          <strong className="text-lg text-[#F2C94C]">{value}%</strong>
        </span>
        <input
          type="range"
          name="minimumForm"
          min={0}
          max={100}
          step={1}
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
          className="mt-3 h-2 w-full cursor-pointer accent-[#F2C94C]"
        />
      </label>
      <TrainingSubmitButton pendingLabel="Enregistrement…">
        Enregistrer le seuil
      </TrainingSubmitButton>
    </form>
  );
}

type TrainingPlanChoiceOption<Value extends string> = {
  value: Value;
  label: ReactNode;
  disabled?: boolean;
};

function TrainingPlanChoice<Value extends string>({
  id,
  label,
  currentLabel,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  currentLabel: string;
  value: Value;
  options: TrainingPlanChoiceOption<Value>[];
  onChange: (value: Value) => void;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const labelId = `${id}-label`;
  const valueId = `${id}-value`;

  function closeChoice() {
    if (detailsRef.current) detailsRef.current.open = false;
    summaryRef.current?.focus();
  }

  return (
    <>
      <span id={labelId} className="text-[10px] font-black uppercase tracking-[0.13em] text-[#60756E]">
        {label}
      </span>
      <details
        ref={detailsRef}
        name="training-plan-choice"
        className="group mt-2"
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !event.currentTarget.open) return;
          event.preventDefault();
          event.stopPropagation();
          closeChoice();
        }}
      >
        <summary
          id={id}
          ref={summaryRef}
          aria-labelledby={`${labelId} ${valueId}`}
          className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl border border-[#315B3E]/15 bg-white px-3 py-2 text-sm font-bold text-[#183F37] outline-none focus-visible:border-[#278B70] focus-visible:ring-2 focus-visible:ring-[#278B70]/15 [&::-webkit-details-marker]:hidden"
        >
          <span id={valueId} className="min-w-0 break-words">{currentLabel}</span>
          <span aria-hidden="true" className="shrink-0 text-[#60756E] group-open:rotate-180">⌄</span>
        </summary>
        <ul
          aria-labelledby={labelId}
          className="mt-1 max-h-64 space-y-1 overflow-y-auto overscroll-contain rounded-xl border border-[#315B3E]/15 bg-white p-1"
        >
          {options.map((option) => (
            <li key={option.value}>
              <button
                type="button"
                aria-pressed={value === option.value}
                disabled={option.disabled}
                onClick={() => {
                  onChange(option.value);
                  closeChoice();
                }}
                className="min-h-11 w-full rounded-lg px-2 py-2 text-left text-xs font-bold leading-4 text-[#183F37] outline-none hover:bg-[#F0F7F3] aria-pressed:bg-[#DFF4EC] aria-pressed:text-[#176951] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#278B70]/40 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

const TRAINING_DOMAIN_OPTIONS = TRAINING_DOMAINS.map((domain) => ({
  value: domain,
  label: getTrainingDomainChoiceLabel(domain),
}));

export function RiderTrainingPlanFields({
  riderId,
  riderCountryCode,
  trainers,
  tutorialTargetPrefix,
}: {
  riderId: string;
  riderCountryCode: string;
  trainers: TeamTrainer[];
  tutorialTargetPrefix?: string;
}) {
  const editor = useTrainingPlansEditor();
  const plan = editor.plansByRiderId[riderId];
  if (!plan) {
    throw new Error(`Programme d’entraînement introuvable pour ${riderId}.`);
  }

  const { intensity, domain, trainerContractId } = plan;
  const formDelta = getTrainingFormDelta(intensity);
  const selectedTrainer = trainers.find(
    (trainer) => trainer.contractId === trainerContractId,
  );
  const nationalityBonus =
    selectedTrainer?.countryCode.toUpperCase() === riderCountryCode.toUpperCase();
  const intensityLabelId = `training-intensity-${riderId}`;
  const domainSelectId = `training-domain-${riderId}`;
  const trainerSelectId = `training-trainer-${riderId}`;

  const coachOptions: TrainingPlanChoiceOption<string>[] = [
    { value: "", label: "Sans entraîneur" },
    ...trainers.map((trainer) => {
      const assignedRiderCount = editor.trainerAssignmentCounts[trainer.contractId] ?? 0;
      const isAtCapacity = assignedRiderCount >= trainer.riderCapacity;
      const additionalTalents = trainer.talents
        .map((talent) => `${talent.specialtyLabel} +${talent.efficiencyBonus}%`)
        .join(", ");

      return {
        value: trainer.contractId,
        disabled: isAtCapacity && trainer.contractId !== trainerContractId,
        label: (
          <>
            {trainer.firstName} {trainer.lastName} · {trainer.countryCode} · N
            {trainer.level} · Base {trainer.specialtyLabel} +
            {trainer.efficiencyBonus}%
            {additionalTalents
              ? ` · Lignes ${additionalTalents}`
              : " · Sans ligne supplémentaire"}
            {` · ${assignedRiderCount}/${trainer.riderCapacity}`}
            {isAtCapacity ? " · Complet" : ""}
          </>
        ),
      };
    }),
  ];

  function updateIntensity(value: number) {
    if (!Number.isFinite(value)) return;
    editor.updatePlan(riderId, {
      intensity: Math.min(100, Math.max(0, Math.round(value))),
    });
  }

  return (
    <div
      data-tutorial-id={
        tutorialTargetPrefix ? `${tutorialTargetPrefix}-setup` : undefined
      }
      className="grid min-w-0 gap-4 lg:grid-cols-[minmax(210px,1.2fr)_minmax(170px,0.9fr)_minmax(190px,1fr)] lg:items-end"
    >
      <div
        data-tutorial-id={
          tutorialTargetPrefix ? `${tutorialTargetPrefix}-intensity` : undefined
        }
        className="min-w-0"
      >
        <div className="flex items-center justify-between gap-3">
          <span
            id={intensityLabelId}
            className="text-[10px] font-black uppercase tracking-[0.13em] text-[#60756E]"
          >
            Intensité
          </span>
          <label className="flex min-h-9 items-center overflow-hidden rounded-lg border border-[#315B3E]/20 bg-white shadow-sm focus-within:border-[#278B70] focus-within:ring-2 focus-within:ring-[#278B70]/15">
            <span className="sr-only">Saisir l’intensité d’entraînement</span>
            <input
              type="number"
              name={`training-intensity-${riderId}`}
              min={0}
              max={100}
              step={1}
              inputMode="numeric"
              value={intensity}
              onChange={(event) => updateIntensity(event.target.valueAsNumber)}
              className="h-9 w-16 bg-transparent px-2 text-right text-sm font-black text-[#176951] outline-none"
            />
            <span className="pr-2 text-xs font-black text-[#60756E]">%</span>
          </label>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={intensity}
          aria-labelledby={intensityLabelId}
          onChange={(event) => updateIntensity(event.target.valueAsNumber)}
          className="mt-3 h-2 w-full cursor-pointer accent-[#176951]"
        />
        <TrainingIntensityPresets intensity={intensity} onChange={updateIntensity} />
        <span
          className={`mt-2 block text-[10px] font-black ${
            formDelta < 0 ? "text-[#B54242]" : "text-[#278B70]"
          }`}
        >
          Forme : {formDelta > 0 ? "+" : ""}
          {formDelta} point{Math.abs(formDelta) > 1 ? "s" : ""} / séance
        </span>
      </div>

      <div
        data-tutorial-id={
          tutorialTargetPrefix ? `${tutorialTargetPrefix}-domain` : undefined
        }
      >
        <TrainingPlanChoice
          id={domainSelectId}
          label="Domaine"
          currentLabel={getTrainingDomainChoiceLabel(domain)}
          value={domain}
          options={TRAINING_DOMAIN_OPTIONS}
          onChange={(domain) => editor.updatePlan(riderId, { domain })}
        />
        <TrainingDomainGainBreakdown domain={domain} className="mt-1.5" />
      </div>

      <div
        data-tutorial-id={
          tutorialTargetPrefix ? `${tutorialTargetPrefix}-trainer` : undefined
        }
      >
        <TrainingPlanChoice
          id={trainerSelectId}
          label="Entraîneur assigné"
          currentLabel={selectedTrainer ? `${selectedTrainer.firstName} ${selectedTrainer.lastName}` : "Sans entraîneur"}
          value={selectedTrainer?.contractId ?? ""}
          options={coachOptions}
          onChange={(contractId) => editor.updatePlan(riderId, { trainerContractId: contractId || null })}
        />
        {selectedTrainer ? (
          <span className="mt-2 block rounded-xl border border-[#315B3E]/12 bg-[#F7FAF8] p-3">
            <span className="block text-[9px] font-black uppercase tracking-[0.13em] text-[#60756E]">
              Talents de l’entraîneur
            </span>
            <span className="mt-2 flex items-center justify-between gap-3 text-[11px] font-black text-[#183F37]">
              <span>Compétence de base · {selectedTrainer.specialtyLabel}</span>
              <span className="shrink-0 text-[#176951]">
                +{selectedTrainer.efficiencyBonus}%
              </span>
            </span>
            {selectedTrainer.talents.length > 0 ? (
              <span className="mt-2 block border-t border-[#315B3E]/10 pt-2">
                {selectedTrainer.talents.map((talent) => (
                  <span
                    key={`${selectedTrainer.contractId}-${talent.slot}`}
                    className="mt-1 flex items-center justify-between gap-3 text-[11px] font-black text-[#183F37] first:mt-0"
                  >
                    <span>
                      Ligne {talent.slot} · {talent.specialtyLabel}
                    </span>
                    <span className="shrink-0 text-[#176951]">
                      +{talent.efficiencyBonus}%
                    </span>
                  </span>
                ))}
              </span>
            ) : (
              <span className="mt-2 block border-t border-[#315B3E]/10 pt-2 text-[10px] font-bold text-[#60756E]">
                Aucune ligne supplémentaire
              </span>
            )}
            <span
              className={`mt-2 block border-t border-[#315B3E]/10 pt-2 text-[10px] font-black ${
                (editor.trainerAssignmentCounts[selectedTrainer.contractId] ??
                  0) >= selectedTrainer.riderCapacity
                  ? "text-[#B54242]"
                  : "text-[#60756E]"
              }`}
            >
              {editor.trainerAssignmentCounts[selectedTrainer.contractId] ?? 0}/
              {selectedTrainer.riderCapacity} coureurs suivis
              {(editor.trainerAssignmentCounts[selectedTrainer.contractId] ??
                0) >= selectedTrainer.riderCapacity
                ? " · quota atteint"
                : ""}
            </span>
          </span>
        ) : null}
        {nationalityBonus ? (
          <span className="mt-2 block text-[10px] font-black text-[#8A6B16]">
            {`Affinité nationale active · +${TRAINER_NATIONALITY_BONUS_PERCENTAGE} %`}
          </span>
        ) : null}
      </div>
      {editor.failureByRiderId[riderId] ? <p role="alert" className="rounded-xl border border-[#B54242]/20 bg-[#FFF1F1] px-3 py-3 text-xs font-bold text-[#963838] lg:col-span-3">
        Non enregistré : {editor.failureByRiderId[riderId]} Vos réglages sont conservés ; corrigez ce programme puis validez à nouveau.
      </p> : null}
    </div>
  );
}

function useTrainingPlansEditor() {
  const editor = useContext(TrainingPlansEditorContext);
  if (!editor) {
    throw new Error(
      "RiderTrainingPlanFields doit être rendu dans TrainingPlansEditor.",
    );
  }
  return editor;
}

function TrainingSubmitButton({
  children,
  pendingLabel,
}: {
  children: ReactNode;
  pendingLabel: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#176951] px-4 text-xs font-black uppercase tracking-[0.11em] text-white transition hover:bg-[#0B302B] disabled:cursor-wait disabled:bg-[#B8C8C2]"
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

function TrainingPlansSubmitButton({ count }: { count: number }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#F2C94C] px-4 text-center text-xs font-black uppercase tracking-[0.08em] text-[#0B302B] transition hover:bg-[#FFE071] disabled:cursor-wait disabled:bg-[#91A59D] disabled:text-white sm:min-w-56"
    >
      {pending
        ? "Validation…"
        : count === 1
          ? "Valider la modification"
          : "Valider les modifications"}
    </button>
  );
}
