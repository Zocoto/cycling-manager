"use client";

import { useState, useSyncExternalStore } from "react";
import { CX_OPENING_TICKS, CX_SECTOR_TICKS, CX_TICKS, CX_TICK_MS, type CxRider, type CxState } from "@/lib/game/cyclocross-types";
import { cxAbility, cxTerrain, cxSectorIndex, CX_SECTORS } from "@/lib/game/cyclocross-terrain";
import { cxPlanKey, cxSprintStart, quickOrder, type CxControls } from "./cyclocross-assist";
import { actions, canProtect, choose, targetsFor, type Choices, type OrderAction } from "./cyclocross-model";
import { CxActionIcon } from "./cyclocross-action-icon";
import { CxGuide } from "./cyclocross-guide";
import { cxTags } from "./cyclocross-scene";
import css from "./cyclocross-team-plan.module.css";

const subscribe = () => () => {};

export function savedPlan(key?: string) {
  try { return key ? sessionStorage.getItem(key) : null; }
  catch { return null; }
}

// The race log is immutable before the start. Only preselect the orders
// in this tab, and keep each choice tied to the rider, never to a bib slot.
export function CxStartPlan({ teamId, raceId, own }: { teamId: string; raceId: string; own: CxRider[] }) {
  const key = cxPlanKey(teamId, raceId);
  const [picked, setPicked] = useState<Choices>();
  const [blocked, setBlocked] = useState(false);
  const stored = useSyncExternalStore(subscribe, () => savedPlan(key), () => null);
  let choices: Choices = {};
  try { choices = picked ?? JSON.parse(stored ?? "null")?.choices ?? {}; } catch { /* No preset. */ }
  function change(id: string, value: string) {
    const next = quickOrder(choices, id, 0, !value ? null : value === "manage" ? "manage" : "protect",
      value && value !== "manage" ? value : undefined);
    try {
      sessionStorage.setItem(key, JSON.stringify({ manual: false, choices: next }));
      setPicked(next);
      setBlocked(false);
    } catch { setBlocked(true); }
  }
  return <details className={css.start}>
    <summary>Plan de départ</summary>
    {own.map((r, i) => <label key={r.id}>
      <span>{i + 1} · {r.name}</span>
      <select value={choices[r.id]?.targetId ?? choices[r.id]?.action ?? ""}
        onChange={event => change(r.id, event.target.value)}>
        <option value="">Auto</option>
        <option value="manage">Se placer</option>
        {own.filter(m => m.id !== r.id).map(m => <option key={m.id} value={m.id}
          disabled={!canProtect(r.id, m.id, choices) || own.some(q => q.id !== r.id && choices[q.id]?.targetId === m.id) ||
            own.some(q => choices[q.id]?.targetId === r.id)}>
          Protéger · {m.name}
        </option>)}
      </select>
    </label>)}
    <p>{blocked ? "Stockage indisponible. Donne tes consignes en direct." :
      "Garde cette manche ouverte dans cet onglet pour appliquer ton plan au départ. En ton absence, l’IA prend le relais."}</p>
  </details>;
}

type Props = {
  state: CxState;
  own: CxRider[];
  rider: CxRider;
  live: boolean;
  multi: boolean;
  controls: CxControls;
  onChange: (value: CxControls) => void;
  onFocus: (id: string) => void;
};

export function CxTeamPlan({ state, own, rider, live, controls, onChange, onFocus, multi }: Props) {
  const { manual } = controls;
  return <div className={css.panel} data-manual={manual} role="group" aria-label="Pilotage des coureurs">
    <div className={css.bar}>
      <strong>{manual ? "Pilotage manuel" : "Mes coureurs"}</strong>
      <button type="button" aria-pressed={manual} onClick={() => onChange({ ...controls, manual: !manual })}>
        {manual ? "Mode simple" : "Manuel"}
      </button>
      <CxGuide teamId={rider.teamId} live={live} />
    </div>
    <div role="group" aria-label="Choisir le coureur à piloter" className={css.bibs}>
      {own.map((r, i) => <button key={r.id} type="button" aria-pressed={!multi && r.id === rider.id}
        title={r.name} aria-label={"Piloter " + r.name} onClick={() => onFocus(r.id)}>
        <b style={{ backgroundColor: cxTags[i] }}>{i + 1}</b>
        <span>{r.name.split(" ").at(-1)}</span>
      </button>)}
    </div>
    {manual ? <p>Choisis un coureur ou coche plusieurs noms pour une consigne groupée.</p> :
      <QuickActions key={rider.id} state={state} rider={rider} choices={controls.choices}
        onChange={choices => onChange({ manual, choices })} />}
  </div>;
}

type TargetAction = "protect" | "follow" | "respond";

function QuickActions({ state, rider, choices, onChange }: {
  state: CxState; rider: CxRider; choices: Choices; onChange: (choices: Choices) => void;
}) {
  const { tick, standings, riders } = state;
  const { id, teamId } = rider;
  const pos = standings.find(s => s.id === id)!;
  const choice = choices[id];
  const move = choice?.once;
  const reserve = pos.kick ?? pos.energy;
  const final = tick >= CX_TICKS - 2 * CX_SECTOR_TICKS;
  const sprint = tick >= cxSprintStart;
  const [picking, setPicking] = useState<TargetAction>();
  const targets = {
    protect: targetsFor(state, pos, teamId, "protect").filter(m => canProtect(id, m.id, choices) &&
      !Object.entries(choices).some(([other, c]) => other !== id && c.action === "protect" && c.targetId === m.id)),
    follow: targetsFor(state, pos, teamId, "follow"),
    respond: targetsFor(state, pos, teamId, "respond").filter(s => riders.some(r => r.id === s.id && r.teamId !== teamId)),
  };
  const who = (target?: string) => riders.find(r => r.id === target)?.name;
  const activePicker = picking && targets[picking].length && !sprint ? picking : undefined;
  function apply(action: OrderAction | null, target?: string) {
    if ((action === "protect" || action === "follow" || action === "respond") && !target &&
        !(action === "respond" && move?.action === "respond")) {
      setPicking(picking === action ? undefined : action);
      return;
    }
    setPicking(undefined);
    if (action === "attack" || action === "respond" || action === "sprint") {
      const cancel = move?.action === action;
      onChange(choose(choices, id, tick, action, cancel ? undefined : action === "sprint" ? 100 : action === "respond" ? 90 : 94,
        cancel ? undefined : target));
    } else {
      onChange(quickOrder(choices, id, tick, action, target));
    }
  }

  function button(action: OrderAction | null, label: string, blocked = false) {
    const selected = action === null ? !choice?.action && !move && !choice?.next :
      action === choice?.action || action === move?.action;
    const cancel = action && action === move?.action;
    return <button type="button" aria-pressed={selected} disabled={blocked && !cancel}
      title={action ? actions[action].hint : "Confier ce coureur à l’IA"}
      data-burst={action === "attack" || action === "sprint" || action === "respond"}
      data-picking={!!action && action === activePicker} onClick={() => apply(action)}>
      <CxActionIcon action={action ?? "auto"} />
      {cancel ? "Annuler" : label}
    </button>;
  }

  function hint() {
    if (pos.attacking) return "Attaque annoncée. Ton coureur part à la fin de ce tronçon.";
    if (move?.action === "respond") return <>Contre prévu dans la roue de {who(move.targetId)}.</>;
    if (move?.action === "attack") return <>Attaque prévue à la sortie du prochain tronçon · {CX_SECTORS[cxSectorIndex(tick + CX_SECTOR_TICKS)]}</>;
    if (move?.action === "sprint") return "Sprint prévu au prochain instant.";
    if (pos.dropping) return "Ton coureur perd le contact. Passe en Auto pour tenter de recoller.";
    if (sprint && !choice?.action) return reserve < 6 ? "Réserve trop basse pour sprinter. Tiens jusqu’à la ligne." :
      "Le sprint est automatique. Laisse ton coureur jouer le final.";
    if (choice?.action === "protect" && choice.targetId) return <>Protection de {who(choice.targetId)}</>;
    if (choice?.action === "follow" && choice.targetId) return <>Dans la roue de {who(choice.targetId)}</>;
    if (choice?.assistUntil && (choice.action === "solo" || choice.action === "pull")) {
      return <>{choice.action === "solo" ? "Effort individuel" : "Relais"} · Fin de l’effort dans {(choice.assistUntil - tick) * CX_TICK_MS / 1000} s</>;
    }
    if (targets.respond.length && reserve >= 15) return <>{who(targets.respond[0].id)} attaque. Contre pour suivre sa roue.</>;
    if (reserve < 23) return "Garde ta réserve pour la dernière ligne droite.";
    if (tick >= CX_OPENING_TICKS && !final) {
      const end = tick - tick % CX_SECTOR_TICKS + 2 * CX_SECTOR_TICKS - 1;
      const terrain = cxTerrain(state.course, end);
      if (reserve >= 40 && cxAbility(rider, state.course, terrain).local >= 2) {
        return <>Terrain favorable pour {rider.name}. Attaque maintenant pour sortir ici · {terrain.label}</>;
      }
    }
    if (choice?.action) return <>{actions[choice.action].label} · {actions[choice.action].hint}</>;
    return "Touche un dossard pour changer de coureur. Chacun garde sa consigne.";
  }

  return <>
    <div className={css.active} aria-live="polite">
      <strong>{rider.name}</strong>
      <b title="Énergie CX">⚡ {Math.floor(pos.energy)} %</b>
      <b title="Réserve d’attaque">↗ {Math.floor(reserve)} %</b>
    </div>
    <div className={css.buttons} role="group" aria-label={"Consignes de " + rider.name}>
      {button(null, "Auto")}
      {button("manage", "Se placer", sprint || pos.energy < 1)}
      {button("pull", "Relayer", sprint || pos.energy < 6)}
      {button("solo", "Accélérer", sprint || pos.energy < 6)}
      {button("protect", "Protéger", sprint || !targets.protect.length)}
      {button("follow", "Suivre", sprint || !targets.follow.length)}
      {final ? button("sprint", "Sprint", reserve < 6 || (pos.attacking && (tick + 1) % CX_SECTOR_TICKS === 0)) :
        button("attack", "Attaquer", pos.attacking || pos.dropping || reserve < 23)}
      {button("respond", "Contrer", !targets.respond.length || pos.attacking || reserve < 15)}
    </div>
    {activePicker ? <div className={css.targets}>
      <strong>{activePicker === "protect" ? "Équipier à protéger" : activePicker === "follow" ? "Roue à suivre" : "Attaquant à contrer"}</strong>
      {targets[activePicker].length <= 4 ? targets[activePicker].map(t => <button type="button" key={t.id}
        onClick={() => apply(activePicker, t.id)}>{who(t.id)}</button>) :
        <select aria-label="Choisir un coureur" value="" onChange={e => apply(activePicker, e.target.value)}>
          <option value="" disabled>Choisir un coureur</option>
          {targets[activePicker].map(t => <option key={t.id} value={t.id}>{who(t.id)}</option>)}
        </select>}
      <button type="button" onClick={() => setPicking(undefined)}>Fermer</button>
    </div> : <p className={css.tip} role="status" data-alert={!!pos.dropping || !!targets.respond.length}>{hint()}</p>}
  </>;
}
