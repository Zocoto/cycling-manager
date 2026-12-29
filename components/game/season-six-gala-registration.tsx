"use client";

import { useActionState, useId, useState } from "react";
import {
  saveSeasonSixGalaRegistrationAction,
  withdrawSeasonSixGalaRegistrationAction,
} from "@/app/jeu/gala-saison-6/actions";
import {
  buildSeasonSixGalaSelections,
  getSeasonSixGalaCourseCapacity,
  initialGalaS6RegistrationState,
  isSeasonSixGalaContinentalRiderEligible,
  type GalaS6Rider,
  type SeasonSixGalaContext,
} from "@/lib/game/season-six-gala-registration";
import { GALA_S6_COURSES, SEASON_SIX_GALA, type SeasonSixGalaProgram } from "@/lib/game/season-six-gala";
import { useUnsavedManagementChanges } from "./use-management-draft";
import styles from "./season-five-gala-registration.module.css";
import theme from "./season-six-gala-registration.module.css";

const ratings = [
  ["mountain", "MON"], ["hills", "VAL"], ["flat", "PLA"],
  ["time_trial", "CLM"], ["cobbles", "PAV"], ["sprint", "SPR"],
] as const;
type Rating = typeof ratings[number][0];
const programName = (program: SeasonSixGalaProgram) => program === "pro-tour" ? "Pro Tour" : "Continental";

const programs = ["pro-tour", "continental"] as const;

export function SeasonSixGalaRegistration({ context }: { context: SeasonSixGalaContext }) {
  // A capacity-only refresh must not erase a local draft. A new persisted lineup
  // (or a withdrawal from another tab) must never leave the old team editable.
  const revision = JSON.stringify([context.team?.id, context.program, context.selections]);
  return <Editor key={revision} context={context} />;
}

function Editor({ context }: { context: SeasonSixGalaContext }) {
  const id = useId();
  const [program, setProgram] = useState<SeasonSixGalaProgram>(context.program ?? "pro-tour");
  const [activeCourse, setActiveCourse] = useState(() => GALA_S6_COURSES.find(c => context.selections[c.id]?.length)?.id);
  const [selections, setSelections] = useState(context.selections);
  const [saved, setSaved] = useState({ program: context.program, selections: context.selections });
  const [editorOpen, setEditorOpen] = useState(false);
  const [confirmWithdrawal, setConfirmWithdrawal] = useState(false);
  const [lastMutation, setLastMutation] = useState<"save" | "withdraw" | null>(null);
  const [sort, setSort] = useState<{ key: Rating | "name"; descending: boolean } | null>(null);
  const slots = GALA_S6_COURSES.map(course => {
    const capacity = getSeasonSixGalaCourseCapacity(context, course.id);
    // A saved lineup holds its place in this race only, even when the DS is editing it.
    const registered = Boolean(saved.selections[course.id]?.length);
    return { course, ...capacity, registered, blocked: !registered && (capacity.count === null || capacity.isFull) };
  });
  const courses = slots.filter(slot => slot.course.program === program);
  const current = courses.find(slot => slot.course.id === activeCourse)
    ?? courses.find(slot => selections[slot.course.id]?.length)
    ?? courses.find(slot => !slot.blocked)
    ?? courses[0];
  const course = current.course;
  const selected = selections[course.id] ?? [];
  const submitted = buildSeasonSixGalaSelections(program, selections);
  const blockedDraft = courses.find(slot => slot.blocked && submitted[slot.course.id].length > 0);
  const dirty = JSON.stringify(submitted) !== JSON.stringify(buildSeasonSixGalaSelections(program, saved.selections));
  const anyChanges = GALA_S6_COURSES.some(value => JSON.stringify(selections[value.id] ?? []) !== JSON.stringify(saved.selections[value.id] ?? []));
  useUnsavedManagementChanges(anyChanges);

  const [state, action, saving] = useActionState(async (previous: typeof initialGalaS6RegistrationState, form: FormData) => {
    const nextProgram = form.get("program") as SeasonSixGalaProgram;
    const result = await saveSeasonSixGalaRegistrationAction(previous, form);
    setLastMutation("save");
    if (result.status === "success") {
      const nextSelections = JSON.parse(String(form.get("selections"))) as Record<string, string[]>;
      setSaved({ program: nextProgram, selections: nextSelections });
      setSelections(nextSelections);
      setEditorOpen(false);
      setConfirmWithdrawal(false);
    }
    return result;
  }, initialGalaS6RegistrationState);
  const [withdrawalState, withdraw, withdrawing] = useActionState(async (previous: typeof initialGalaS6RegistrationState, form: FormData) => {
    const result = await withdrawSeasonSixGalaRegistrationAction(previous, form);
    setLastMutation("withdraw");
    if (result.status === "success") {
      setSaved({ program: null, selections: {} });
      setSelections({});
      setConfirmWithdrawal(false);
      setEditorOpen(false);
    }
    return result;
  }, initialGalaS6RegistrationState);
  const pending = saving || withdrawing;

  if (context.unavailable) return <section id="inscriptions-gala-s6" className={`${styles.panel} ${theme.panel}`}>
    <p role="alert">Les inscriptions sont temporairement indisponibles. Rechargez la page dans quelques instants.</p>
  </section>;
  if (!context.team) return <section id="inscriptions-gala-s6" className={`${styles.panel} ${theme.panel}`}>
    <h2>Votre équipe au départ</h2><p>Une équipe de saison 6 est nécessaire pour participer au gala.</p>
  </section>;

  const allowed = new Set(context.riders.filter(rider => program === "pro-tour" || isSeasonSixGalaContinentalRiderEligible({
    ...rider, continentalAdmitted: saved.program === "continental" && rider.continentalAdmitted === true,
  })).map(rider => rider.rider_id));
  const present = new Set(context.riders.map(rider => rider.rider_id));
  const hasDepartedRiders = Object.values(submitted).some(ids => ids.some(riderId => !present.has(riderId)));
  const invalid = Object.values(submitted).some(ids => ids.some(riderId => !allowed.has(riderId)));
  const complete = courses.filter(slot => {
    const count = submitted[slot.course.id].length;
    return !slot.blocked && count >= SEASON_SIX_GALA.minRiders && count <= SEASON_SIX_GALA.maxRiders;
  }).length;
  const incomplete = Object.values(submitted).some(ids => ids.length > 0 && (ids.length < SEASON_SIX_GALA.minRiders || ids.length > SEASON_SIX_GALA.maxRiders));
  const valid = complete > 0 && !incomplete && !invalid;
  const primary: Rating = course.profile === "Montagne" ? "mountain" : course.profile === "Vallons" ? "hills" : course.profile === "Pavés" ? "cobbles" : "sprint";
  const sortKey = sort?.key ?? primary;
  const descending = sort?.descending ?? true;
  const riders = !editorOpen ? [] : [...context.riders].sort((a, b) => Number(allowed.has(b.rider_id)) - Number(allowed.has(a.rider_id))
    || (sortKey === "name"
      ? (descending ? -1 : 1) * `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, "fr")
      : (descending ? -1 : 1) * (Number(a[sortKey]) - Number(b[sortKey])))
    || a.last_name.localeCompare(b.last_name, "fr") || a.rider_id.localeCompare(b.rider_id));
  function toggle(riderId: string) {
    setLastMutation(null);
    if (current.blocked && !selected.includes(riderId)) return;
    setSelections(previous => {
      const current = previous[course.id] ?? [];
      return { ...previous, [course.id]: current.includes(riderId)
        ? current.filter(value => value !== riderId)
        : current.length < SEASON_SIX_GALA.maxRiders && allowed.has(riderId) ? [...current, riderId] : current };
    });
  }
  function changeSort(key: Rating | "name") {
    setSort({ key, descending: sortKey === key ? !descending : key !== "name" });
  }
  const disabled = !context.isOpen || pending;

  return <section id="inscriptions-gala-s6" className={`${styles.panel} ${theme.panel} ${saved.program ? styles.registeredPanel : ""}`} aria-labelledby={`${id}-title`}>
    <header className={styles.heading}>
      <div><p className={styles.eyebrow}>Votre inscription · {programName(saved.program ?? program)}</p><h2 id={`${id}-title`}>{saved.program ? "Votre équipe est inscrite." : "Votre équipe au départ."}</h2></div>
      <div className={styles.identity}><strong>{context.team.identityReady && context.team.futureName || context.team.name}</strong>
        <span>{context.team.identityReady ? "Identité de saison 7" : "Identité de saison 7 à confirmer"}</span></div>
    </header>
    <p className={styles.deadline}>Fin des inscriptions · <time dateTime={context.closesAt}>{SEASON_SIX_GALA.registrationDeadlineLabel}</time></p>
    <div className={theme.programs} role="group" aria-label="Choisir la catégorie de mon équipe">
      {programs.map(value => {
        const races = slots.filter(slot => slot.course.program === value);
        const available = races.filter(slot => slot.count !== null && !slot.isFull).length;
        const locked = Boolean(saved.program && saved.program !== value);
        return <button type="button" key={value} aria-pressed={program === value}
          disabled={pending || locked} data-gala-program-capacity={value}
          onClick={() => {
            if (value === program) return;
            setProgram(value);
            setSort(null);
            setLastMutation(null);
          }}>
          <strong>{programName(value)}</strong>
          {context.isOpen && <span>{!available && races.some(slot => slot.count === null) ? "Places indisponibles" :
            <>{available} / {races.length} courses disponibles</>}</span>}
        </button>;
      })}
    </div>
    {saved.program ? <p className={styles.savedProgram}><strong>Inscription confirmée en {programName(saved.program)}</strong> · {Object.values(saved.selections).filter(ids => (ids?.length ?? 0) >= 7).length} / 3 courses.</p> : null}
    {!context.isOpen ? <p role="status" className={styles.notice}>Les inscriptions sont closes.{saved.program ? " Vos compositions restent consultables." : null}</p> : null}
    {context.isOpen || saved.program ? <details className={styles.editor} data-gala-own-editor open={editorOpen}
      onToggle={event => setEditorOpen(event.currentTarget.open)}>
      <summary><span>{!context.isOpen ? "Voir mes compositions" : saved.program ? "Modifier mes compositions" : "Composer mon équipe"}</span><span aria-hidden="true">⌄</span></summary>
      {editorOpen ? <div className={styles.editorBody}>
    {context.isOpen ? <p className={styles.instructions}>Une seule catégorie par DS. Choisissez 7 à 8 coureurs par course. Vous pouvez enregistrer une course, puis compléter les autres plus tard.</p> : null}
    <div className={styles.courseTabs} role="group" aria-label="Course à composer">
      {courses.map(({ course: value, count, limit, isFull, registered }) => <button key={value.id} type="button" aria-pressed={course.id === value.id}
        data-gala-course-capacity={value.id}
        disabled={pending} onClick={() => { setActiveCourse(value.id); setSort(null); }}>
        <strong>{value.name}</strong>
        <span>
          {(selections[value.id] ?? []).length} / 8 coureurs
          {context.isOpen && <span>{count === null ? "Places indisponibles" :
            <>{count} / {limit} équipes{registered ? " · Inscrite" : isFull ? " · Complète" : count === limit - 1 ? " · 1 place" : ""}</>}</span>}
        </span>
      </button>)}
    </div>
    {context.isOpen && (blockedDraft || current.blocked) ? <p className={styles.notice} role="status">
      {blockedDraft && <strong>{blockedDraft.course.name} · </strong>}
      {!(blockedDraft ?? current).isFull
        ? "Rechargez la page pour vérifier les places disponibles avant de vous inscrire."
        : blockedDraft ? "Videz les courses complètes non enregistrées pour valider les autres." : "Cette course est complète."}
    </p> : null}
    <form action={action} onReset={event => event.preventDefault()}>
      <input type="hidden" name="program" value={program} />
      <input type="hidden" name="previousProgram" value={saved.program ?? ""} />
      <input type="hidden" name="selections" value={JSON.stringify(submitted)} />
      <div className={styles.selectionHeader}><h3>{course.name}</h3><strong>{selected.length} / 8</strong>
        <button type="button" disabled={disabled || selected.length === 0} onClick={() => { setLastMutation(null); setSelections(previous => ({ ...previous, [course.id]: [] })); }}>Vider cette course</button></div>
      <p className={styles.hint}>Notes de saison 6, sans équipement. Cliquez sur une note pour trier.</p>
      {program === "continental" ? <p className={styles.hint}>75 maximum dans les six notes primaires à l’admission. Les coureurs déjà admis restent éligibles s’ils progressent.</p> : null}
      <div className={styles.tableScroll} role="region" aria-label="Effectif disponible pour le gala" tabIndex={0}>
        <table className={styles.riders}><thead><tr><th scope="col" aria-sort={sortKey === "name" ? descending ? "descending" : "ascending" : "none"}>
          <button type="button" onClick={() => changeSort("name")}>Coureur {sortKey === "name" ? descending ? "↓" : "↑" : "↕"}</button></th>
          {ratings.map(([key, label]) => <th key={key} scope="col" aria-sort={sortKey === key ? descending ? "descending" : "ascending" : "none"}>
            <button type="button" onClick={() => changeSort(key)}>{label} {sortKey === key ? descending ? "↓" : "↑" : "↕"}</button></th>)}
        </tr></thead><tbody>{riders.map(rider => <RiderChoice key={rider.rider_id} rider={rider} checked={selected.includes(rider.rider_id)}
          ineligible={!allowed.has(rider.rider_id)} disabled={disabled || (!selected.includes(rider.rider_id) && (current.blocked || selected.length >= SEASON_SIX_GALA.maxRiders || !allowed.has(rider.rider_id)))}
          onToggle={() => toggle(rider.rider_id)} />)}</tbody></table>
      </div>
      {context.isOpen && invalid ? <div role="alert" className={styles.error}><p>Un coureur sélectionné n’est plus éligible. Retirez-le avant d’enregistrer.</p>
        {hasDepartedRiders ? <button type="button" disabled={disabled} onClick={() => {
          setLastMutation(null);
          setSelections(previous => Object.fromEntries(Object.entries(previous).map(([courseId, ids]) => [courseId, (ids ?? []).filter(riderId => present.has(riderId))])));
        }}>Retirer les coureurs sortis de l’effectif</button> : null}</div> : null}
      {context.isOpen ? <div className={styles.saveBar}>
        <p>{complete} / 3 courses prêtes<span>{incomplete ? "Complétez à 7 coureurs les courses commencées, ou videz-les." : dirty ? "Modifications à enregistrer" : saved.program === program ? "Compositions enregistrées" : "Choisissez vos coureurs."}</span></p>
        <button type="submit" disabled={disabled || Boolean(blockedDraft) || !valid || !dirty}>{saving ? "Enregistrement…" : "Valider mes inscriptions"}</button>
      </div> : null}
    </form>
    </div> : null}
    </details> : null}
    {lastMutation === "save" && !pending && state.message ? <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? styles.error : styles.success}>{state.message}</p> : null}
    {saved.program && context.isOpen ? <div className={styles.withdrawal}>
      <p>Pour changer de catégorie, retirez d’abord votre inscription actuelle.</p>
      {!confirmWithdrawal ? <button type="button" disabled={pending} onClick={() => setConfirmWithdrawal(true)}>Retirer toutes mes inscriptions</button> : <form action={withdraw}>
        <p>Retirer toutes vos compositions et libérer vos places ?</p>
        <button type="submit" disabled={pending}>{withdrawing ? "Retrait…" : "Retirer mes inscriptions"}</button>
        <button type="button" disabled={pending} onClick={() => setConfirmWithdrawal(false)}>Conserver mes inscriptions</button>
      </form>}
    </div> : null}
    {lastMutation === "withdraw" && !pending && withdrawalState.message ? <p role={withdrawalState.status === "error" ? "alert" : "status"} className={withdrawalState.status === "error" ? styles.error : styles.success}>{withdrawalState.message}</p> : null}
  </section>;
}

function RiderChoice({ rider, checked, disabled, ineligible, onToggle }: {
  rider: GalaS6Rider; checked: boolean; disabled: boolean; ineligible: boolean; onToggle: () => void;
}) {
  return <tr data-selected={checked} data-ineligible={ineligible}>
    <th scope="row"><label><input type="checkbox" checked={checked} disabled={disabled} onChange={onToggle} />
      <span><strong>{rider.first_name} {rider.last_name}</strong>{ineligible ? <small>Inéligible en Continental</small> : null}</span></label></th>
    {ratings.map(([key]) => <td key={key}>{Number.isFinite(Number(rider[key])) ? Number(rider[key]).toLocaleString("fr-FR", { maximumFractionDigits: 3 }) : "—"}</td>)}
  </tr>;
}
