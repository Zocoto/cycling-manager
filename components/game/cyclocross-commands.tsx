import { useState, type ReactNode } from "react";
import { cxMaxEffort, CX_RELAY_MIN_EFFORT, energyCost } from "@/lib/game/cyclocross-engine";
import { CX_SECTOR_TICKS, CX_TICK_MS, CX_TICKS, type CxRider, type CxStanding, type CxState } from "@/lib/game/cyclocross-types";
import { CxActionIcon } from "./cyclocross-action-icon";
import {
  actions, canAttack, canProtect, choose, continuous, instant, preset, schedule, targetsFor,
  type Choices, type Continuous, type OrderAction,
} from "./cyclocross-model";
import css from "./cyclocross-pilot.module.css";

const compact: Partial<Record<OrderAction, string>> = {
  manage: "Position", solo: "Solo", respond: "Contrer", sprint: "Sprint",
};

type Props = {
  state: CxState;
  pos: CxStanding;
  rider: CxRider;
  choices: Choices;
  clock: ReactNode;
  onChange: (next: Choices) => void;
};

export const sectors = ["Prairie", "Bourbier", "Talus", "Relances"];

export function CxCommands({ state, pos, rider, choices, clock, onChange }: Props) {
  const { tick, riders } = state;
  const { id, teamId } = rider;
  const nextTick = tick + CX_SECTOR_TICKS - tick % CX_SECTOR_TICKS;
  const nextSector = nextTick < CX_TICKS ? sectors[(nextTick / CX_SECTOR_TICKS) % sectors.length] : null;
  const [editing, setEditing] = useState<number>();
  // Editing the next sector never interrupts a live order. The editor returns
  // to the current sector on the same tick the scheduled order takes effect.
  const planning = editing === nextTick;
  const choice = choices[id];
  const next = choice?.next;
  const action = planning ? next?.action : choice?.action;
  const targetId = planning ? next?.targetId : choice?.targetId;
  const once = choice?.once?.action;
  const wheels = targetsFor(state, pos, teamId, "follow");
  const mates = targetsFor(state, pos, teamId, "protect");
  const attackers = pos.attacking ? [] : targetsFor(state, pos, teamId, "respond");

  function set(order: Continuous, effort?: number, target?: string) {
    onChange(planning ? schedule(choices, id, tick, order, effort, target)
      : choose(choices, id, tick, order, effort, target));
  }
  function limit(order: OrderAction) {
    return cxMaxEffort(order, pos.energy, rider, pos, tick);
  }
  function power(order: OrderAction) {
    const requested = planning && next?.action === order ? next.effort : choice?.efforts[order] ?? actions[order].effort;
    return Math.min(requested, limit(order));
  }
  function slider(order: OrderAction) {
    const max = limit(order);
    const scheduled = planning && action === order;
    return <label className={css.power}>
      <input type="range" min={0} max={max} value={power(order)} disabled={!max}
        aria-label={rider.name + " · Effort pour " + actions[order].label.toLowerCase() + (scheduled ? " · " + nextSector : "")}
        onChange={event => scheduled ? set(order, event.target.valueAsNumber, targetId)
          : onChange(preset(choices, id, order, event.target.valueAsNumber))} />
      <b>{power(order)} %</b>
    </label>;
  }
  function supportTaken(target: string) {
    return Object.entries(choices).some(([other, c]) => {
      const plan = planning && c.next ? c.next : c;
      return other !== id && plan.action === "protect" && plan.targetId === target;
    });
  }
  const availableMate = mates.some(s => !supportTaken(s.id));
  const waiting = !planning && action === "protect" && targetId && !canProtect(id, targetId, choices);
  function options(list: CxStanding[], protect = false) {
    return <>
      <option disabled value="">Choisir un coureur</option>
      {list.map(s => {
        const target = riders.find(r => r.id === s.id)!;
        const taken = protect && supportTaken(s.id);
        return <option key={s.id} value={s.id} disabled={taken}>
          {target.name} · {target.teamName}{!protect && target.teamId === teamId && " · Équipier"}
          {taken && " · Déjà protégé"}
        </option>;
      })}
    </>;
  }
  function button(key: OrderAction, selected: boolean, activate: () => void) {
    const reason = !limit(key) ? "Réserve insuffisante."
      : key === "protect" && !availableMate ? "Aucun équipier disponible."
      : key === "follow" && !wheels.length ? "Aucune roue à suivre."
      : key === "attack" && !canAttack(state, pos) ? pos.attacking ? "Attaque en cours." : "Dernier tronçon."
      : pos.attacking && (key === "respond" || (key === "sprint" && nextTick === tick + 1)) ? "Attaque en cours."
      : key === "respond" && !attackers.length ? "Aucune attaque dans ce groupe." : "";
    const { label, hint } = actions[key];
    return <button key={key} type="button" aria-pressed={selected} aria-label={label}
      title={label + " · " + (reason || hint)} onClick={activate} disabled={!!reason}>
      <CxActionIcon action={key} />
      <span>{compact[key] ?? label}</span>
      {key === "respond" && !!attackers.length && <b>{attackers.length}</b>}
    </button>;
  }
  const picking = action === "protect" || action === "follow";
  const reserve = pos.kick ?? pos.energy;
  const counterTarget = once === "respond" && riders.find(r => r.id === choice.once?.targetId);
  // Quote the selected solo pace at current fatigue. The duration is an
  // estimate only: bursts and repeated efforts can change the next cost.
  const soloCost = action === "solo" && !planning ? energyCost("solo", power("solo"), rider, pos, tick) : 0;
  const turns = soloCost > 0 ? Math.floor(pos.energy / soloCost) : 0;
  const seconds = CX_TICK_MS / 1000;

  return <div className={css.commands}>
    <div className={css.regular}>
      <div className={css.timing} role="group" aria-label="Quand appliquer la consigne">
        <button aria-pressed={!planning} onClick={() => setEditing(undefined)}>Maintenant</button>
        {nextSector && <button aria-pressed={planning} onClick={() => setEditing(nextTick)}
          title="Préparer le prochain tronçon" aria-label={"Prochain tronçon · " + nextSector}>
          → {nextSector}
        </button>}
        {clock}
      </div>
      <div className={css.orders} role="group" aria-label={planning ? "Consigne du prochain tronçon" : "Consigne continue"}>
        {continuous.map(key => button(key, action === key, () => set(key)))}
      </div>
      {picking && <label className={css.target}>
        {action === "protect" ? "Équipier à protéger" : "Roue à suivre"}
        <select value={targetId ?? ""} onChange={event => set(action, undefined, event.target.value)}>
          {options(action === "protect" ? mates : wheels, action === "protect")}
        </select>
      </label>}
      {action && <div className={css.effort}><strong>{actions[action].label}</strong>{slider(action)}</div>}
      <p className={css.muted}>
        {!action ? planning ? "Choisis une consigne pour le prochain tronçon." : "L’IA décide. Choisis une consigne pour reprendre la main."
          : picking && !targetId ? <b>Choisis un coureur pour activer la consigne.</b>
          : waiting ? "Protection en attente pendant la manœuvre de ton équipier."
          : action === "follow" && power(action) < 30 ? <b>Effort insuffisant pour tenir la roue · 30 % minimum.</b>
          : action === "protect" && power(action) < 40 ? <b>Protection inactive · Effort minimum de 40 %.</b>
          : action === "pull" && power(action) < CX_RELAY_MIN_EFFORT ? <b>Relais non partagé · {CX_RELAY_MIN_EFFORT} % d’effort minimum.</b>
          : action === "pull" ? <>Dès {CX_RELAY_MIN_EFFORT} % d’effort chacun, les relayeurs économisent de l’énergie, même entre équipes.</>
          : soloCost > 0 ? <>
            {soloCost < 0.1 ? "< 0,1" : "−" + soloCost.toFixed(1).replace(".", ",")} d’énergie / {seconds} s.
            {tick + turns < (next?.tick ?? CX_TICKS) && <b> Encore ≈ {turns * seconds} s à ce rythme.
              {turns <= CX_SECTOR_TICKS && " Réduis l’effort pour tenir."}</b>}
          </>
          : actions[action].hint}
        {action && limit(action) < 100 && <b> Effort limité à {limit(action)} %.</b>}
        {pos.prepared && !planning && <b> Bien placé pour la suite.</b>}
      </p>
      {next && <div className={css.queued}>
        <span><b>→ {nextSector} · {actions[next.action].label} {next.effort} %</b>
          {next.targetId && " · " + riders.find(r => r.id === next.targetId)?.name}
          {planning && <small>Garde cette manche ouverte.</small>}
        </span>
        <button aria-label="Annuler la prochaine consigne" onClick={() => onChange(schedule(choices, id, tick, null))}>Annuler</button>
      </div>}
    </div>
    <div className={css.bursts}>
      <div className={css.caption}>
        <strong>Action ponctuelle</strong>
        {once ? <button aria-label="Annuler l’action ponctuelle" onClick={() => onChange(choose(choices, id, tick, once))}>Annuler</button>
          : !!attackers.length && <span>{attackers.length > 1 ? "Attaques en cours" : "Attaque en cours"}</span>}
      </div>
      <div className={css.instant} role="group" aria-label="Action ponctuelle">
        {instant.map(key => <div key={key}>
          {button(key, once === key, () => onChange(choose(choices, id, tick, key)))}
          {slider(key)}
        </div>)}
      </div>
      {once === "respond" && <label className={css.target}>
        Attaquant à contrer
        <select value={choice.once?.targetId ?? ""} onChange={event => onChange(choose(choices, id, tick, "respond", undefined, event.target.value))}>
          {options(attackers)}
        </select>
      </label>}
      <p className={css.muted}>
        {reserve < 6 ? <b>Réserve d’attaque insuffisante · 6 % minimum.</b>
          : once && !power(once) ? <b>Augmente l’effort pour activer cette action.</b>
          : once === "respond" && !choice.once?.targetId ? <b>Choisis l’attaquant à contrer.</b>
          : once === "attack" ? <><b>Attaque prévue · {nextSector} · {power(once)} %</b> Départ à la fin du prochain tronçon.</>
          : once === "respond" && counterTarget ? <>
            <b>Contre prévu · {counterTarget.name} · {power(once)} %</b> Le contre consomme moins d’énergie que l’attaque.
          </>
          : once ? <><b>{actions[once].label} · {power(once)} %</b> {actions[once].hint}</>
          : pos.attacking ? "Ton attaque part à la fin de ce tronçon."
          : !!attackers.length ? "Tu peux contrer avant la fin du tronçon."
          : !nextSector ? "Dernier tronçon. Prépare le sprint."
          : "Prépare une attaque pour le prochain tronçon."}
      </p>
    </div>
  </div>;
}
