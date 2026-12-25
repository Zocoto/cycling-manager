"use client";

import { useActionState, useState } from "react";

import {
  castFederationRaceVoteAction,
  saveFederationRaceDraftAction,
  submitFederationRaceVoteAction,
} from "@/app/jeu/federations/governance-actions";
import { initialFederationGovernanceActionState } from "@/lib/game/federation-action-states";
import {
  FEDERATION_RACE_CATEGORY_OPTIONS,
  FEDERATION_RACE_TIER_REQUIREMENTS,
  createFederationRaceStage,
  getFederationRaceAdjustments,
  getFederationRaceStartOptions,
  inferFederationRaceProfile,
  meetsFederationRaceCreationTier,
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
  "min-h-11 w-full min-w-0 rounded-xl border border-[#315B3E]/18 bg-white px-3 text-sm font-bold text-[#183F37] outline-none transition focus:border-[var(--federation-secondary,#278B70)] disabled:cursor-not-allowed disabled:bg-[#EEF3F1]";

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
  { value: "flat", label: "Sprint" },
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

type Project = NonNullable<FederationRaceCreationState["project"]>;
const primaryButton = "min-h-11 rounded-xl bg-[#176951] px-4 py-2 text-sm font-black text-white disabled:cursor-not-allowed disabled:bg-[#D8E4DE] disabled:text-[#586F65]";
const secondaryButton = "min-h-11 rounded-xl border border-[#C5D8CD] bg-white px-4 py-2 text-sm font-black text-[#176951] disabled:opacity-60";
const card = "min-w-0 rounded-2xl border border-[#DCE7E1] bg-white p-4 sm:p-5";
const title = "text-lg font-black tracking-tight text-[#183F37]";
const hint = "text-sm font-semibold leading-relaxed text-[#506B61]";
const warning = "rounded-xl bg-[#FFF2DF] px-3 py-2 text-sm font-bold text-[#814714]";

export function FederationRaceCreationPanel({
  countryCode, gameYear, state,
}: {
  countryCode: string;
  gameYear: number;
  state: FederationRaceCreationState;
}) {
  const { project, terms } = state;
  const taken = terms?.existingRaceCount ?? 0;
  const capacity = terms?.capacity ?? 0;
  const inVote = project?.status === "voting";
  const accepted = project?.status === "scheduled" || project?.status === "active";
  const [voteState, voteAction, votePending] = useActionState(
    castFederationRaceVoteAction, initialFederationGovernanceActionState,
  );
  const locked = !terms ? "La capacité de création est indisponible. Réessayez dans quelques instants."
    : gameYear < FEDERATION_RACE_CREATION_START_GAME_YEAR ? "La création de courses ouvre en saison 4."
    : !terms.officeLevel ? "Construisez le Bureau d’organisation pour obtenir deux places hors locales."
    : taken >= capacity ? "Toutes les places sont occupées. Les courses existantes sont conservées. Un retrait voté libère sa place la saison suivante."
    : !state.voteWindowOpen ? "La période d’ouverture des votes est terminée."
    : !state.viewerIsPresident ? "Le président élu prépare la course. Les membres votent ensuite pendant 24 h."
    : null;

  return (
    <section id="creation-course" className="scroll-mt-24 space-y-4 text-[#183F37]">
      {inVote || accepted ? (
        <div className={card}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className={title}>{project.name}</h2>
            <span className="rounded-full bg-[#E4F4ED] px-3 py-1 text-xs font-black text-[#176951]">
              {accepted ? `Course homologuée · Saison ${project.activationGameYear}` : "Vote fédéral en cours"}
            </span>
          </div>
          <RouteSummary project={project} calendar={state.calendar} />
          <Budget project={project} balance={state.availableBalance} reserved />
          {inVote ? (
            <VotingProject countryCode={countryCode} project={project} canVote={state.canVote}
              action={voteAction} actionState={voteState} pending={votePending} />
          ) : (
            <p className={hint}>Le projet de cette saison a été adopté. La première édition est incluse dans le prix de création.</p>
          )}
        </div>
      ) : (
        <>
          <div className={card}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className={title}>Créer une course du pays</h2>
                <p className={hint}>Un seul projet adopté cette saison, pour le calendrier de la saison {state.targetGameYear}.</p>
              </div>
              {terms ? (
                <div className="rounded-xl bg-[#E8F3ED] px-4 py-2 text-sm font-bold">
                  <strong className="mr-2 text-xl font-black tabular-nums">{taken} / {capacity}</strong>
                  courses hors locales
                </div>
              ) : null}
            </div>
            {terms ? (
              <details className="mt-3 text-xs font-semibold leading-relaxed text-[#49665A]">
                <summary className="cursor-pointer font-black text-[#176951]">Comment obtenir une place ?</summary>
                <p className="mt-2">Chaque classique ou tour du pays compte une fois, y compris en Élite et Mondiale. Les locales, championnats et compétitions internationales sont exclus.</p>
                <p>Bureau d’organisation · niveau {terms.officeLevel}. Deux places au niveau 1, puis une place de plus par niveau.</p>
                <p>Renommée · {terms.liveRenown ?? terms.renown}/1 000. Une place supplémentaire à partir de 800.</p>
                <p>Calendrier territorial · {terms.denseCalendar ? "actif" : "inactif"}. Une place supplémentaire avec cette spécialisation dès le niveau 3.</p>
              </details>
            ) : null}
            {locked ? <p className={`mt-3 ${warning}`}>{locked}</p> : null}
            {project?.status === "rejected" && (
              <p className={`mt-3 ${warning}`}>
                {project.decisionError === "schedule_unavailable" ? "Créneau à revoir" : "Projet refusé"} · {project.approveVotes} pour · {project.rejectVotes} contre. La réservation a été remboursée.
              </p>
            )}
            {project?.status === "cancelled" ? <p className={hint}>Ce projet a été annulé pour cette saison.</p> : null}
          </div>
          {state.canCreate && !locked && (!project || ["draft", "rejected"].includes(project.status)) ? (
            <CreationForm countryCode={countryCode} state={state} />
          ) : null}
        </>
      )}
    </section>
  );
}

function CreationForm({ countryCode, state }: { countryCode: string; state: FederationRaceCreationState }) {
  const { project, terms, targetGameYear, calendar } = state;
  const [actionState, action, pending] = useActionState(
    saveFederationRaceDraftAction, initialFederationGovernanceActionState,
  );
  const [submitState, submitAction, submitPending] = useActionState(
    submitFederationRaceVoteAction, initialFederationGovernanceActionState,
  );
  const [name, setName] = useState(project?.name ?? "");
  const [shortName, setShortName] = useState(project?.shortName ?? "");
  const [raceFormat, setRaceFormat] = useState<FederationRaceFormat>(project?.raceFormat ?? "one_day");
  const [categoryCode, setCategoryCode] = useState<FederationRaceCategoryCode>(project?.categoryCode ?? "regional");
  const [route, setRoute] = useState(() => project?.stages.length ? project.stages : [createFederationRaceStage("hilly", "Étape 1")]);
  const stages = raceFormat === "one_day" ? route.slice(0, 1) : route;
  const options = getFederationRaceStartOptions(calendar, stages);
  const suggested = options.filter(option => !option.reason).sort((a, b) => a.competition - b.competition).slice(0, 3);
  const [date, setDate] = useState(() => project
    ? `${project.startDay}-${project.startSlot}` : suggested[0]?.key ?? "2-early");
  const selected = options.find(option => option.key === date);
  const startDay = selected?.startDay ?? project?.startDay ?? 2;
  const startSlot = selected?.startSlot ?? project?.startSlot ?? "early";
  const scheduleReady = state.calendarStatus === "ready" && !!selected && !selected.reason;
  const normalized = stages.map(stage => ({ ...stage, name: stage.name.trim() }));
  const blueprint = { raceFormat, categoryCode, startDay, startSlot, stages: normalized };
  const draft = { ...blueprint, cost: getFederationRaceCost({ categoryCode, stageCount: stages.length, terms }), activationGameYear: targetGameYear };
  const issue = getFederationRaceTimeTrialError(targetGameYear, raceFormat, stages);
  const tierAllowed = meetsFederationRaceCreationTier(categoryCode, terms);
  const minimum = FEDERATION_RACE_TIER_REQUIREMENTS[categoryCode];
  const liveRenown = terms?.liveRenown ?? terms?.renown ?? 0;
  const canSave = tierAllowed && !issue && (scheduleReady || state.calendarStatus === "pending") && !pending && !submitPending;
  const saved = project && project.name === name.trim().replace(/\s+/g, " ") &&
    project.shortName === shortName.trim().replace(/\s+/g, " ").toUpperCase() &&
    categoryCode === project.categoryCode && project.raceFormat === raceFormat &&
    project.startDay === startDay && project.startSlot === startSlot &&
    sameSteps(project.stages, normalized) &&
    project.cost.creationMoney === draft.cost.creationMoney && project.cost.creationReputation === 0 &&
    project.cost.annualMaintenance === draft.cost.annualMaintenance;
  const affordable = state.availableBalance >= draft.cost.creationMoney;
  const affordableCategory = FEDERATION_RACE_CATEGORY_OPTIONS.find(option =>
    meetsFederationRaceCreationTier(option.code, terms) &&
    getFederationRaceCost({ categoryCode: option.code, stageCount: stages.length, terms }).creationMoney <= state.availableBalance,
  );
  const updateStage = (index: number, stage: FederationRaceStageBlueprint) =>
    setRoute(route.map((item, i) => i === index ? { ...stage, profileType: inferFederationRaceProfile(stage) } : item));

  return (
    <>
      <form action={action} className="space-y-4">
        <input type="hidden" name="countryCode" value={countryCode} />
        <input type="hidden" name="blueprint" value={JSON.stringify(blueprint)} />
        <div className={card}>
          <h3 className={title}>1. Dessiner le parcours</h3>
          <div className="mt-4 grid grid-cols-6 gap-3 xl:grid-cols-[2fr_1fr_1fr_1fr]">
            <Field label="Nom de la course" className="col-span-4 xl:col-span-1">
              <input name="name" className={fieldClassName} value={name} onChange={event => setName(event.target.value)} minLength={4} maxLength={80} required />
            </Field>
            <Field label="Sigle" className="col-span-2 xl:col-span-1">
              <input name="shortName" className={fieldClassName} value={shortName} onChange={event => setShortName(event.target.value.toUpperCase())} minLength={2} maxLength={12} required />
            </Field>
            <Field label="Catégorie" className="col-span-3 xl:col-span-1">
              <select className={fieldClassName} aria-describedby="creation-conditions" value={categoryCode} onChange={event => setCategoryCode(event.target.value as FederationRaceCategoryCode)}>
                {FEDERATION_RACE_CATEGORY_OPTIONS.slice().reverse().map(option => <option key={option.code} value={option.code}>{option.label}</option>)}
              </select>
            </Field>
            <Field label="Format" className="col-span-3 xl:col-span-1">
              <select className={fieldClassName} value={raceFormat} onChange={event => {
                if (event.target.value === "stage_race" && route.length === 1) setRoute([...route, createFederationRaceStage("flat", "Étape 2")]);
                setRaceFormat(event.target.value as FederationRaceFormat);
              }}>
                <option value="one_day">Classique</option>
                <option value="stage_race">Tour</option>
              </select>
            </Field>
          </div>
          <div id="creation-conditions" role="status" className={`mt-3 ${tierAllowed ? hint : warning}`}>
            {!tierAllowed && <p>Devis uniquement. Pour déposer le projet, atteignez les seuils de cette catégorie.</p>}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <span>Bureau requis · niveau {minimum.office} (actuellement {state.officeLevel})</span>
              {minimum.renown > 0 && <span>Renommée requise · {minimum.renown} (actuellement {liveRenown})</span>}
            </div>
          </div>
          {stages.map((stage, index) => (
            <StageEditor key={index} stage={stage} stageIndex={index} startDay={startDay} startSlot={startSlot}
              canRemove={stages.length > 2} onChange={value => updateStage(index, value)}
              onRemove={() => setRoute(route.filter((_, i) => i !== index))} />
          ))}
          {raceFormat === "stage_race" && stages.length < 8 && (
            <button type="button" className={`mt-3 ${secondaryButton}`} onClick={() => setRoute([...route, createFederationRaceStage("hilly", `Étape ${route.length + 1}`)])}>
              + Ajouter une étape
            </button>
          )}
          {issue ? <p role="alert" className={`mt-3 ${warning}`}>{issue}</p> : null}
        </div>
        <div className={card}>
          <h3 className={title}>2. Choisir une date</h3>
          {state.calendarStatus === "ready" ? (
            <>
              <p className={hint}>Départs les moins chargés sur l’ensemble du parcours · heure de Paris.</p>
              <div className="my-3 grid gap-2 sm:grid-cols-3">
                {suggested.map(option => (
                  <button type="button" key={option.key} aria-pressed={option.key === date} onClick={() => setDate(option.key)}
                    className="min-h-11 rounded-xl border border-[#C6DBD1] px-3 py-2 text-left max-sm:flex max-sm:items-center max-sm:justify-between text-sm font-black aria-pressed:border-[#176951] aria-pressed:bg-[#E4F4ED]">
                    {describeDate(option.startDay, option.startSlot, calendar)}
                    <span className="block text-xs font-semibold">{option.competition} autres départs</span>
                  </button>
                ))}
              </div>
              <Field label="Toutes les dates">
                <select value={date} className={fieldClassName} onChange={event => setDate(event.target.value)}>
                  {options.map(option => (
                    <option key={option.key} value={option.key} disabled={!!option.reason}>
                      {describeDate(option.startDay, option.startSlot, calendar)} · {option.reason || `${option.competition} autres départs`}
                    </option>
                  ))}
                </select>
              </Field>
              {!scheduleReady ? <p className={`mt-2 ${warning}`}>Choisissez un autre départ. Chaque étape doit avoir un créneau libre.</p> : null}
            </>
          ) : (
            <p className={warning}>{state.calendarStatus === "pending"
              ? "Le calendrier est en préparation. Enregistrez un brouillon provisoire, puis vérifiez la date avant le vote."
              : "Le calendrier est indisponible. Réessayez dans quelques instants."}</p>
          )}
        </div>
        <div className={card}>
          <h3 className={title}>3. Vérifier le projet</h3>
          <RouteSummary project={draft} calendar={calendar} />
          <Budget project={draft} balance={state.availableBalance} terms={terms} />
          {!tierAllowed && <p className={`mb-3 ${warning}`}>Conditions de catégorie non remplies. Consultez les seuils à l’étape 1.</p>}
          {(!affordable || !tierAllowed) && affordableCategory ? (
            <button type="button" className={secondaryButton} onClick={() => setCategoryCode(affordableCategory.code)}>
              Passer en {affordableCategory.label} · {formatMoney(getFederationRaceCost({ categoryCode: affordableCategory.code, stageCount: stages.length, terms }).creationMoney)}
            </button>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="submit" className={secondaryButton} disabled={!canSave}>
              {pending ? "Enregistrement…" : project ? "Mettre à jour le brouillon" : "Enregistrer le brouillon"}
            </button>
            <span className={hint}>{saved ? "Brouillon à jour" : "Le brouillon ne réserve aucun fonds."}</span>
          </div>
          {actionState.status === "error" ? <ActionFeedback {...actionState} /> : null}
        </div>
      </form>
      <form action={submitAction} className={card}>
        <input type="hidden" name="countryCode" value={countryCode} />
        <input type="hidden" name="projectId" value={project?.id ?? ""} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="submit" className={primaryButton} disabled={!saved || !scheduleReady || !affordable || !canSave}>
            {submitPending ? "Ouverture du vote…" : "Soumettre au vote pendant 24 h"}
          </button>
          {state.voteDeadline && <p className={hint}>Ouverture du vote jusqu’au {formatDateTime(state.voteDeadline)} · Paris</p>}
        </div>
        <p className={`mt-2 ${hint}`}>Le vote réserve le prix de création. La fédération est remboursée si le vote échoue ou si la programmation devient impossible. Votre vote favorable est automatique et modifiable.</p>
        {tierAllowed && !saved && project ? <p className={warning}>Enregistrez les modifications avant le vote.</p> : null}
        <ActionFeedback {...submitState} />
      </form>
    </>
  );
}

function sameSteps(a: FederationRaceStageBlueprint[], b: FederationRaceStageBlueprint[]) {
  // jsonb key order differs from the client object order after a server round trip.
  return a.length === b.length && a.every((stage, i) =>
    stage.name === b[i].name && stage.stageType === b[i].stageType && stage.profileType === b[i].profileType &&
    stage.segments.length === b[i].segments.length && stage.segments.every((segment, j) => {
      const current = b[i].segments[j];
      return segment.distanceKm === current.distanceKm && segment.surfaceType === current.surfaceType &&
        segment.terrainType === current.terrainType && segment.averageGradientPct === current.averageGradientPct;
    }));
}

function describeDate(day: number, slot: FederationRaceDaySlot, calendar: FederationRaceCalendarDay[]) {
  const date = calendar.find(item => item.dayNumber === day)?.calendarDate;
  return `J${day}${date ? " · " + date.slice(5, 10).split("-").reverse().join("/") : ""} · ${slot === "early" ? "14 h" : "18 h"}`;
}

function RouteSummary({ project, calendar }: {
  project: Pick<Project, "categoryCode" | "stages" | "startDay" | "startSlot" | "raceFormat">;
  calendar: FederationRaceCalendarDay[];
}) {
  const distance = project.stages.reduce((sum, stage) => sum + getFederationRaceStageDistance(stage), 0);
  return (
    <div className="my-3">
      <p className="text-sm font-black">
        {project.raceFormat === "one_day" ? "Classique" : "Tour"} · {FEDERATION_RACE_CATEGORY_OPTIONS.find(option => option.code === project.categoryCode)?.label} · {formatDistance(distance)}
      </p>
      <ol className={project.stages.length > 1 ? "mt-2 grid gap-2 sm:grid-cols-2" : "mt-2"}>
        {project.stages.map((stage, stageIndex) => {
          const slot = getFederationRaceScheduledSlot({ ...project, stageIndex });
          return (
            <li key={stageIndex} className="flex items-center justify-between gap-2 rounded-xl bg-[#F3F8F5] p-3 text-xs font-semibold">
              <div className="min-w-0 wrap-anywhere">
                <p className="font-black">{describeDate(slot.dayNumber, slot.daySlot, calendar)}</p>
                {project.stages.length > 1 ? <p>{stage.name}</p> : null}
                <p>{stageLabel(stage)} · {formatDistance(getFederationRaceStageDistance(stage))}</p>
              </div>
              <RouteGraph stage={stage} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function stageLabel(stage: FederationRaceStageBlueprint) {
  return stage.stageType === "road" ? PROFILE_OPTIONS.find(item => item.value === stage.profileType)?.label
    : STAGE_TYPE_OPTIONS.find(item => item.value === stage.stageType)?.label;
}

function RouteGraph({ stage }: { stage: FederationRaceStageBlueprint }) {
  const distance = getFederationRaceStageDistance(stage);
  if (!distance) return null;
  let height = 0;
  let length = 0;
  const points = [{ x: 0, height: 0 }];
  for (const segment of stage.segments) {
    length += segment.distanceKm;
    height += segment.distanceKm * segment.averageGradientPct;
    points.push({ x: 180 * length / distance, height });
  }
  const floor = Math.min(...points.map(point => point.height));
  const span = Math.max(50, ...points.map(point => point.height - floor));
  const line = points.map(point => `${point.x},${39 - (point.height - floor) * 35 / span}`).join(" ");
  return (
    <svg aria-hidden="true" className="h-12 w-28 max-w-[42%] sm:w-40" viewBox="0 0 180 48" preserveAspectRatio="none">
      <polygon points={`0,47 ${line} 180,47`} fill="#B7DFCD" />
      <polyline points={line} fill="none" stroke="#176951" strokeWidth="2" />
      {stage.segments.map((segment, index) => segment.surfaceType === "cobbles" ? (
        <rect key={index} x={points[index].x} width={points[index + 1].x - points[index].x} y="42" height="5" fill="#9E6700" />
      ) : null)}
    </svg>
  );
}

function Budget({ project, balance, reserved = false, terms }: {
  project: Pick<Project, "categoryCode" | "stages" | "cost" | "activationGameYear">;
  balance: number;
  reserved?: boolean;
  terms?: FederationRaceCreationState["terms"];
}) {
  const { cost, activationGameYear } = project;
  const remaining = balance - (reserved ? 0 : cost.creationMoney);
  const base = getFederationRaceCost({ categoryCode: project.categoryCode, stageCount: project.stages.length });
  const adjustments = getFederationRaceAdjustments(terms);
  return (
    <div className="my-4 space-y-3">
      <dl className="grid gap-3 rounded-xl bg-[#123F36] p-4 text-sm font-bold text-white sm:grid-cols-3 max-sm:[&>div]:flex max-sm:[&>div]:items-center max-sm:[&>div]:justify-between max-sm:[&>div]:gap-1 max-sm:[&_dd]:mt-0 max-sm:[&_dd]:whitespace-nowrap max-sm:[&_dd]:text-base">
        <div>
          <dt>Création · S{activationGameYear} incluse</dt>
          <dd className="mt-1 text-lg font-black text-[#FFE390]">{formatMoney(cost.creationMoney)}</dd>
        </div>
        <div>
          <dt>{reserved ? "Budget disponible" : remaining < 0 ? "Montant manquant" : "Solde après réservation"}</dt>
          <dd className="mt-1 text-lg font-black">{formatMoney(reserved ? remaining : Math.abs(remaining))}</dd>
        </div>
        <div>
          <dt>Entretien annuel dès S{activationGameYear + 1}</dt>
          <dd className="mt-1 text-lg font-black">{formatMoney(cost.annualMaintenance)}</dd>
        </div>
      </dl>
      {!reserved ? (
        <details className="text-sm font-semibold text-[#506B61]">
          <summary className="cursor-pointer font-black text-[#176951]">Pourquoi ce prix ?</summary>
          <p className="mt-2">Tarif de base · {formatMoney(base.creationMoney)}. Renommée −{adjustments.renownDiscount} % · Bureau −{adjustments.officeDiscount} % · Courses existantes +{adjustments.calendarIncrease} %.</p>
          <p>Le prix est arrondi au millier d’euros après ajustements. La remise de renommée est fixée au premier enregistrement. La catégorie et le quota dépendent de la renommée actuelle.</p>
          <p>Budget disponible · {formatMoney(balance)}</p>
        </details>
      ) : null}
      {!reserved && remaining < 0 ? <p className={warning}>{meetsFederationRaceCreationTier(project.categoryCode, terms) ? "Fonds insuffisants pour le vote. Vous pouvez conserver ce brouillon." : "Fonds insuffisants pour le vote."}</p>
        : !reserved && remaining < cost.annualMaintenance ? <p className={warning}>Le solde restant serait inférieur à un an d’entretien.</p> : null}
    </div>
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
      <p className="mt-2 text-sm font-semibold text-[#526C87]">
        Clôture {project.voteClosesAt ? formatDateTime(project.voteClosesAt) : "dans 24 h"} · {cast}/{project.electorateCount} voix exprimées · {project.approveVotes} pour · {project.rejectVotes} contre.
      </p>
      {project.viewerVote ? <p className={hint}>Votre vote · {project.viewerVote === "approve" ? "Pour" : "Contre"}</p> : null}
      {canVote ? (
        <form action={action} className="mt-4 flex flex-wrap gap-3">
          <input type="hidden" name="countryCode" value={countryCode} />
          <input type="hidden" name="projectId" value={project.id} />
          <button name="choice" value="approve" aria-pressed={project.viewerVote === "approve"} disabled={pending} className={`min-h-11 rounded-xl px-5 text-sm font-black ${project.viewerVote === "approve" ? "bg-[#176951] text-white" : "border border-[#176951]/25 bg-white text-[#176951]"}`}>Approuver</button>
          <button name="choice" value="reject" aria-pressed={project.viewerVote === "reject"} disabled={pending} className={`min-h-11 rounded-xl px-5 text-sm font-black ${project.viewerVote === "reject" ? "bg-[#A23D30] text-white" : "border border-[#A23D30]/25 bg-white text-[#A23D30]"}`}>Refuser</button>
        </form>
      ) : null}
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
    <article className="rounded-2xl border border-[#315B3E]/14 mt-4 bg-[#F8FBF9] p-3 sm:p-4">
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


      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {PROFILE_OPTIONS.map(option => (
            <button type="button" key={option.value} className="min-h-10 rounded-xl border border-[#D4E2DA] bg-white px-3 text-xs font-black text-[#245749] aria-pressed:bg-[#176951] aria-pressed:text-white"
              aria-pressed={option.value === stage.profileType} onClick={() => {
                if (option.value === stage.profileType || option.value === "sprint") return;
                onChange(createFederationRaceStage(option.value, stage.name));
              }}>
              {option.label}
            </button>
          ))}
        </div>
        <RouteGraph stage={stage} />
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-black text-[#176951]">Personnaliser les tronçons</summary>
        <p className={`mt-2 ${hint}`}>Le profil suit le relief et la surface. Choisir un autre modèle remplace les tronçons.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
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
              onChange({ ...stage, stageType });
            }}
          >
            {STAGE_TYPE_OPTIONS.map((option) => (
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
            className="grid grid-cols-2 gap-2 rounded-xl border border-[#315B3E]/10 bg-white p-3 lg:grid-cols-[70px_minmax(92px,1fr)_minmax(100px,1fr)_minmax(100px,1fr)_90px_42px] lg:items-center"
          >
            <span className="self-center text-xs font-black text-[#176951]">
              #{segmentIndex + 1}
            </span>
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-bold lg:hidden">Longueur (km)</span>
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
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-bold lg:hidden">Relief</span>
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
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-bold lg:hidden">Surface</span>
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
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-bold lg:hidden">Pente (%)</span>
              <input
                aria-label={`Pente du tronçon ${segmentIndex + 1}`}
                className={fieldClassName}
                type="number"
                min={segment.terrainType === "climb" ? 0.1 : -30}
                max={segment.terrainType === "descent" ? -0.1 : 30}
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
            </label>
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
              className="h-10 rounded-lg text-lg font-black text-[#B54A3A] disabled:text-[#AAB5B1] max-lg:col-start-2 max-lg:row-start-1 max-lg:w-11 max-lg:justify-self-end"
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
      </details>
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
    <label className={`block min-w-0 ${className}`}>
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

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Paris",
  }).format(new Date(value));
}
