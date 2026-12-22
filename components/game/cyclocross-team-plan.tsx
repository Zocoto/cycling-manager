"use client";

import { useState, useSyncExternalStore } from "react";
import { CX_OPENING_TICKS, CX_SECTOR_TICKS, CX_TICKS, CX_TICK_MS, type CxRider, type CxState } from "@/lib/game/cyclocross-types";
import { cxAbility, cxTerrain, cxSectorIndex, CX_SECTORS } from "@/lib/game/cyclocross-terrain";
import { cxPlanKey, situation, suggestedLeader, type CxControls, type CxPlan } from "./cyclocross-assist";
import { CxActionIcon } from "./cyclocross-action-icon";
import { CxGuide } from "./cyclocross-guide";
import css from "./cyclocross-team-plan.module.css";

const subscribe = () => () => {};

export function savedPlan(key?: string) {
  try { return key ? sessionStorage.getItem(key) : null; }
  catch { return null; }
}

// The race log is immutable before the start. Seed the live room on this
// tab, without pretending a team order has been sent to the server.
export function CxStartPlan({ teamId, raceId, own }: { teamId: string; raceId: string; own: CxRider[] }) {
  const key = cxPlanKey(teamId, raceId);
  const [picked, setPicked] = useState<string>();
  const [blocked, setBlocked] = useState(false);
  const stored = useSyncExternalStore(subscribe, () => savedPlan(key), () => null);
  let leaderId = "";
  try { leaderId = JSON.parse(stored ?? "null")?.plan?.leaderId ?? ""; } catch { /* No preset. */ }
  function change(id: string) {
    try {
      if (id) sessionStorage.setItem(key, JSON.stringify({ plan: { leaderId: id } }));
      else sessionStorage.removeItem(key);
      setPicked(id);
      setBlocked(false);
    } catch { setBlocked(true); }
  }
  return <div className={css.start}>
    <label>Plan de départ
      <select value={own.some(r => r.id === (picked ?? leaderId)) ? picked ?? leaderId : ""}
        onChange={event => change(event.target.value)}>
        <option value="">Auto · L’IA gère l’équipe</option>
        {own.map(r => <option key={r.id} value={r.id}>Protéger · {r.name}</option>)}
      </select>
    </label>
    <p>{blocked ? "Stockage indisponible. Choisis ton leader dans le direct." :
      "Garde cette manche ouverte dans cet onglet pour appliquer ton plan au départ. En ton absence, l’IA prend le relais."}</p>
  </div>;
}

function hint(state: CxState, plan: CxPlan | null, here: ReturnType<typeof situation>) {
  const { tick } = state;
  const { leader, helper, attack, behind, canRespond, canPush, canLaunch, reserve, finishing } = here;
  const who = (id: string) => state.riders.find(r => r.id === id)?.name;
  if (leader.attacking) return "Attaque annoncée. Ton coureur part à la fin de ce tronçon.";
  if (leader.dropping) return "Ton coureur perd le contact. L’effort remonte pour tenter de recoller.";
  if (plan?.move?.action === "respond") return <>Contre prévu dans la roue de {who(plan.move.targetId)}.</>;
  if (plan?.move) return <>Attaque prévue à la sortie du prochain tronçon · {CX_SECTORS[cxSectorIndex(tick + CX_SECTOR_TICKS)]}</>;
  if (finishing) return reserve < 6 ? "Réserve trop basse pour sprinter. Tiens jusqu’à la ligne." :
    "Le sprint est automatique. Laisse ton coureur jouer le final.";
  if (plan?.paceUntil) return <>
    {helper ? <>{who(helper.id)} emmène le groupe.</> : "Ton leader accélère seul."} Fin de l’effort dans {((Math.min(plan.paceUntil, CX_TICKS - CX_SECTOR_TICKS) - tick) * CX_TICK_MS) / 1000} s.
  </>;
  if (canRespond && attack) return <>{who(attack.id)} attaque. Contre pour suivre sa roue.</>;
  if (reserve < 23) return "Garde ta réserve pour la dernière ligne droite.";
  if (behind && canPush) return "La tête prend de l’avance. Accélère pour tenter de rentrer.";
  if (tick >= CX_OPENING_TICKS && canLaunch && reserve >= 40) {
    // The acceleration is resolved on the final tick of the *next* sector.
    const end = tick - tick % CX_SECTOR_TICKS + 2 * CX_SECTOR_TICKS - 1;
    const terrain = cxTerrain(state.course, end);
    const rider = state.riders.find(r => r.id === leader.id)!;
    if (cxAbility(rider, state.course, terrain).local >= 2) {
      return <>Terrain favorable pour {rider.name}. Attaque maintenant pour sortir ici · {terrain.label}</>;
    }
  }
  if (plan) return helper ? <>{who(helper.id)} protège ton leader pour économiser son énergie.</> :
    "Aucun équipier disponible dans le groupe. Ton leader gère son effort.";
  if (tick < CX_OPENING_TICKS) return "L’IA gère le départ. Choisis ton leader pour le mettre à l’abri.";
  if (tick >= CX_TICKS - 2 * CX_SECTOR_TICKS) return "Laisse l’IA préparer le sprint ou accélère pour te replacer.";
  return "L’IA gère l’équipe. Protège ton favori ou attaque sur son terrain.";
}

type Props = {
  state: CxState;
  own: CxRider[];
  live: boolean;
  controls: CxControls;
  onChange: (value: CxControls) => void;
  onFocus: (id: string) => void;
};

export function CxTeamPlan({ state, own, live, controls, onChange, onFocus }: Props) {
  const { tick } = state;
  const teamId = own[0].teamId;
  const manual = "manual" in controls;
  const plan = manual ? null : controls.plan;
  const leaderId = plan?.leaderId ?? suggestedLeader(state.course, own).id;
  const here = situation(state, teamId, leaderId);
  const { leader, attack, canLaunch, canRespond, finishing, canPush } = here;
  const move = plan?.move;
  const counter = move ? move.action === "respond" : !!attack;
  function setPlan(next: CxPlan) {
    onChange({ plan: next });
    onFocus(next.leaderId);
  }
  function play() {
    if (move) setPlan({ leaderId });
    else if (attack && canRespond) setPlan({ leaderId, move: { tick, action: "respond", targetId: attack.id } });
    else if (canLaunch) setPlan({ leaderId, move: { tick, action: "attack" } });
  }
  return <div className={css.panel} data-manual={manual} role="group" aria-label="Plan d’équipe">
    <div className={css.bar}>
      <strong>{manual ? "Pilotage manuel" : "Plan d’équipe"}</strong>
      <button type="button" aria-pressed={manual} onClick={() => onChange(manual ? { plan: null } : { manual: {} })}>
        {manual ? "Retour en auto" : "Manuel"}
      </button>
      <CxGuide teamId={teamId} live={live} />
    </div>
    {manual ? <p>Choisis un coureur ou coche plusieurs noms. L’IA s’occupe des autres.</p> : <>
      <label className={css.leader}>
        <span>{plan ? "Leader" : "Leader suggéré"}</span>
        <select value={leaderId} onChange={event => setPlan({ leaderId: event.target.value })}>
          {own.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <b>{Math.floor(leader.energy)} % ⚡</b>
      </label>
      <div className={css.buttons}>
        <button type="button" aria-pressed={!plan} onClick={() => onChange({ plan: null })}>
          <CxActionIcon action="manage" />Auto
        </button>
        <button type="button" aria-pressed={!!plan && !plan.paceUntil && !move} onClick={() => setPlan({ leaderId })}>
          <CxActionIcon action="protect" />Protéger
        </button>
        <button type="button" aria-pressed={!!plan?.paceUntil} disabled={!canPush}
          onClick={() => setPlan({ leaderId, paceUntil: plan?.paceUntil ? undefined : tick + CX_SECTOR_TICKS })}>
          <CxActionIcon action="pull" />Accélérer
        </button>
        <button type="button" className={css.burst} aria-pressed={!!move}
          disabled={!move && !(counter ? canRespond : canLaunch)} onClick={play}>
          <CxActionIcon action={finishing ? "sprint" : counter ? "respond" : "attack"} />
          {move ? "Annuler" : finishing ? "Sprint auto" : counter ? "Contrer" : "Attaquer"}
        </button>
      </div>
      <p className={css.tip} role="status" data-alert={!!leader.dropping || !!attack}>
        {hint(state, plan, here)}
      </p>
    </>}
  </div>;
}
