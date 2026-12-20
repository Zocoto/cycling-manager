import { useState, type ReactNode } from "react";
import { CX_SECTORS, cxSectorIndex } from "@/lib/game/cyclocross-terrain";
import { CX_SECTOR_TICKS, CX_TICKS, type CxState } from "@/lib/game/cyclocross-types";
import { CX_RELAY_MIN_EFFORT } from "@/lib/game/cyclocross-engine";
import { CxActionIcon } from "./cyclocross-action-icon";
import { actions, instant, preset, schedule, type Choices } from "./cyclocross-model";
import { applyCxBatch, batchLimit, batchRiders, commonTargets, type BatchAction, type BatchCommand } from "./cyclocross-batch";
import css from "./cyclocross-pilot.module.css";

type Props = {
  state: CxState;
  teamId: string;
  ids: string[];
  choices: Choices;
  clock: ReactNode;
  onChange: (choices: Choices) => void;
  onClear: () => void;
};

const steady = ["manage", "pull", "solo", "follow"] as const;
const short = { manage: "Position", pull: "Relayer", solo: "Solo", follow: "Suivre", attack: "Attaquer", respond: "Contrer", sprint: "Sprint" };

export function CxBatchCommands({ state, teamId, ids, choices, clock, onChange, onClear }: Props) {
  const { tick } = state;
  const boundary = tick + CX_SECTOR_TICKS - tick % CX_SECTOR_TICKS;
  const next = boundary < CX_TICKS && CX_SECTORS[cxSectorIndex(boundary)];
  const [editing, setEditing] = useState<number>();
  const planning = editing === boundary;
  const [picking, setPicking] = useState<{ action: "follow" | "respond"; tick: number }>();
  const members = batchRiders(state, teamId, ids);
  const split = new Set(members.map(m => m.pos.group)).size > 1;
  const targets = { follow: commonTargets(state, members, "follow"), respond: commonTargets(state, members, "respond") };
  const selection = picking?.tick === boundary && targets[picking.action].length ? picking.action : undefined;
  const plans = ids.map(id => choices[id]);
  const active = steady.find(a => plans.every(c => (planning ? c?.next : c)?.action === a));
  const once = instant.find(a => plans.every(c => c?.once?.action === a));
  const queued = plans.find(c => c?.next)?.next;
  const samePlan = queued && plans.every(c => c?.next?.action === queued.action &&
    c.next.effort === queued.effort && c.next.targetId === queued.targetId);
  const anyOnce = plans.some(c => c?.once);
  const ai = plans.every(c => !c?.action && !c?.once && !c?.next);
  function send(command: BatchCommand) {
    setPicking(undefined);
    onChange(applyCxBatch(state, teamId, choices, ids, command));
  }
  function effort(key: BatchAction) {
    const values = plans.map(c => planning && c?.next?.action === key ? c.next.effort
      : c?.efforts[key] ?? actions[key].effort);
    return values.every(v => v === values[0]) ? values[0] : undefined;
  }
  function reason(key: BatchAction) {
    if (key === "attack" && !next) return "Dernier tronçon.";
    if (key === "respond" && !targets.respond.length) return "Aucune attaque commune à contrer.";
    if (key === "follow" && !targets.follow.length) return "Aucune roue commune à suivre.";
    if (members.some(m => !batchLimit(state, m, key))) return "Un coureur de la sélection ne peut pas effectuer cette action.";
  }
  function button(key: BatchAction, continuous: boolean) {
    const disabled = reason(key);
    const pressed = selection === key || (continuous ? active === key : once === key);
    return <button key={key} type="button" aria-label={actions[key].label}
      aria-pressed={pressed} disabled={!!disabled} title={disabled ?? actions[key].hint}
      onClick={() => {
        if (key === "follow" || key === "respond") {
          setPicking(selection === key ? undefined : { action: key, tick: boundary });
        } else {
          send({ action: key, effort: key === "pull" ? 80 : actions[key].effort, planned: continuous && planning });
        }
      }}>
      <CxActionIcon action={key} /><span>{short[key]}</span>
    </button>;
  }
  function adjustment(key: BatchAction, planned: boolean) {
    const value = effort(key);
    const targetIds = plans.map(c => key === "respond" ? c?.once?.targetId : planned ? c?.next?.targetId : c?.targetId);
    const target = targetIds[0] && targetIds.every(id => id === targetIds[0]) && state.riders.find(r => r.id === targetIds[0]);
    const limited = members.filter(m => batchLimit(state, m, key) < (value ?? 0));
    return <>
      <div className={css.effort}>
        <strong>{actions[key].label}</strong>
        <label className={css.power}>
          <input type="range" min={planned || steady.some(a => a === key) ? 0 : 1} max={100}
            value={value ?? actions[key].effort} aria-label={"Effort groupé · " + actions[key].label}
            onChange={event => {
              // Adjust only the power. The riders may already be following
              // different wheels or countering different attacks.
              const power = event.target.valueAsNumber;
              const nextChoices = ids.reduce((all, id) => {
                const plan = choices[id]?.next;
                return planned && plan ? schedule(all, id, tick, plan.action, power) : preset(all, id, key, power);
              }, choices);
              onChange(nextChoices);
            }} />
          <b>{value === undefined ? "Mixte" : value + " %"}</b>
        </label>
      </div>
      {target && (key === "follow" || key === "respond") && <p className={css.muted}>
        {key === "follow" ? "Roue à suivre" : "Attaquant à contrer"} · {target.name}
      </p>}
      {!!limited.length && <p className={css.muted}>Effort limité · {limited.map(m =>
        m.rider.name + " " + batchLimit(state, m, key) + " %").join(" · ")}</p>}
      {key === "pull" && <p className={css.muted}>
        {value !== undefined && value < CX_RELAY_MIN_EFFORT ? <>Relais non partagé · {CX_RELAY_MIN_EFFORT} % d’effort minimum.</>
          : split ? "Groupes différents. Chacun relaie dans son groupe." : "Les relayeurs se partagent l’effort."}
      </p>}
    </>;
  }
  function targetPicker(key: "follow" | "respond") {
    return <label className={css.target}>{key === "follow" ? "Roue à suivre" : "Attaquant à contrer"}
      <select value="" onChange={event => send({ action: key, targetId: event.target.value,
        effort: actions[key].effort, planned: key === "follow" && planning })}>
        <option value="" disabled>Choisir un coureur</option>
        {targets[key].map(pos => {
          const rider = state.riders.find(r => r.id === pos.id)!;
          return <option key={pos.id} value={pos.id}>{rider.name} · {rider.teamName}</option>;
        })}
      </select>
    </label>;
  }
  return <section className={css.rider} aria-label="Consignes groupées">
    <div className={css.batchTitle}>
      <strong>{ids.length} coureurs sélectionnés</strong>
      <button type="button" onClick={onClear}>Mode individuel</button>
    </div>
    <div className={css.batchNames}>
      {members.map(({ rider, pos }) => <span key={rider.id} title={rider.name}>
        <b>G{(pos.group ?? 0) + 1}</b> {rider.name}
      </span>)}
    </div>
    <div className={css.commands}>
      <div className={css.regular}>
        <div className={css.timing} role="group" aria-label="Quand appliquer la consigne">
          <button type="button" aria-pressed={!planning} onClick={() => { setEditing(undefined); setPicking(undefined); }}>Maintenant</button>
          {next && <button type="button" aria-pressed={planning} aria-label={"Prochain tronçon · " + next}
            onClick={() => { setEditing(boundary); setPicking(undefined); }}>→ {next}</button>}
          {clock}
        </div>
        <div className={css.orders + " " + css.batchOrders} role="group" aria-label={planning ? "Consigne du prochain tronçon" : "Consigne continue"}>
          {steady.map(key => button(key, true))}
        </div>
        {selection === "follow" ? targetPicker("follow") : active && adjustment(active, planning)}
        {queued && <div className={css.queued}>
          <span><b>→ {next} · {samePlan ? actions[queued.action].label + " " + queued.effort + " %" : "Mixte"}</b>
            {planning && <small>Garde cette manche ouverte.</small>}
          </span>
          <button type="button" aria-label="Annuler la prochaine consigne" onClick={() => send({ action: "cancelNext" })}>Annuler</button>
        </div>}
      </div>
      <div className={css.bursts}>
        <div className={css.caption}><strong>Action ponctuelle</strong>
          {anyOnce && <button type="button" aria-label="Annuler l’action ponctuelle" onClick={() => send({ action: "cancelOnce" })}>Annuler</button>}
        </div>
        <div className={css.instant} role="group" aria-label="Action ponctuelle">
          {instant.map(key => button(key, false))}
        </div>
        {selection === "respond" ? targetPicker("respond") : once && adjustment(once, false)}
      </div>
    </div>
    <div className={css.batchFoot}>
      <button type="button" aria-pressed={ai} onClick={() => send({ action: "ai" })}>Pilotage IA</button>
      <span>La protection se règle individuellement.</span>
    </div>
  </section>;
}
