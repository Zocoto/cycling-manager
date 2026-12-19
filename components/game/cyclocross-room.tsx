"use client";

import { Fragment, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cxMaxEffort, cxPoints, stepCx } from "@/lib/game/cyclocross-engine";
import { cxGroups, type CxGroup } from "@/lib/game/cyclocross-groups";
import { cxTerrain, cxTerrainStats } from "@/lib/game/cyclocross-terrain";
import {
  CX_TICKS, CX_TICK_MS, type CxAction, type CxOrders, type CxRace, type CxRequest, type CxRider, type CxState,
} from "@/lib/game/cyclocross-types";
import {
  actions, canProtect, choose, continuous, instant, preset, reconcileChoices, restoreChoices,
  targetsFor, teamOrders, type Choices, type OrderAction,
} from "./cyclocross-model";
import { CyclocrossScene, cxTags } from "./cyclocross-scene";
import css from "./cyclocross-pilot.module.css";

type RoomProps = {
  initial: CxState;
  name: string;
  teamId: string;
  live?: {
    race: CxRace;
    now: () => number;
    request: (body: CxRequest, obsolete?: AbortSignal) => Promise<void>;
  };
  exit?: () => void;
};

const sectors = ["Prairie", "Bourbier", "Talus", "Relances"];
const gap = (seconds: number) => seconds < 0.05 ? "" : " +" + seconds.toFixed(1).replace(".", ",") + "″";
const placing = (index: number) => index ? (index + 1) + "e" : "1er";

function groupTime(group: CxGroup) {
  return group.index ? gap(group.gap) || "m.t." : "En tête";
}

function GroupName({ group }: { group: CxGroup }) {
  const number = group.index + 1;
  return <strong className={css.groupName}><b>G{number}</b>
    {group.label !== "Groupe " + number && group.label}
  </strong>;
}

function GroupRibbon({ groups, own, focusedId }: { groups: CxGroup[]; own: CxRider[]; focusedId?: string }) {
  const active = useRef<HTMLLIElement>(null);
  const ribbon = useRef<HTMLOListElement>(null);
  const focused = groups.find(g => g.members.some(s => s.id === focusedId))?.index;
  useEffect(() => {
    if (!focusedId && ribbon.current) ribbon.current.scrollLeft = 0;
  }, [focusedId]);
  useEffect(() => {
    // Reveal the chosen group inside its rail without scrolling the page.
    const item = active.current;
    const rail = item?.parentElement;
    if (!item || !rail) return;
    const box = item.getBoundingClientRect();
    const bounds = rail.getBoundingClientRect();
    if (box.left < bounds.left) rail.scrollLeft += box.left - bounds.left;
    else if (box.right > bounds.right) rail.scrollLeft += box.right - bounds.right;
  }, [focusedId, focused, groups.length]);
  return <ol ref={ribbon} className={css.groups} aria-label="Groupes en course">
    {groups.map(group => {
      const { members } = group;
      const delta = members[0].gapDelta ?? 0;
      const closing = delta < 0;
      return <li key={group.index} ref={group.index === focused ? active : null} data-focused={group.index === focused}>
        <div>
          <GroupName group={group} />
          <span className={css.count}>{members.length}</span>
        </div>
        <div>
          <span>{groupTime(group)}</span>
          {group.index > 0 && Math.abs(delta) >= 0.05 && (
            <b className={css.trend} data-closing={closing} role="img"
              aria-label={closing ? "Se rapproche de la tête" : "Perd du terrain"}>
              {closing ? "↘" : "↗"}
            </b>
          )}
          {own.map((rider, i) => members.some(pos => pos.id === rider.id) &&
            <span className={css.bib} key={rider.id} style={{ background: cxTags[i] }}
              aria-label={rider.name}>{i + 1}</span>)}
        </div>
      </li>;
    })}
  </ol>;
}

function Countdown({ until, now }: { until: number; now: () => number }) {
  const [seconds, setSeconds] = useState(CX_TICK_MS / 1000);
  useEffect(() => {
    const clock = () => setSeconds(Math.max(0, Math.min(5, Math.ceil((until - now()) / 1000))));
    clock();
    const id = setInterval(clock, 160);
    return () => clearInterval(id);
  }, [until, now]);
  return <strong>{seconds ? "Ordres · " + seconds + " s" : "Calcul…"}</strong>;
}

type ControlProps = {
  state: CxState;
  terrain: ReturnType<typeof cxTerrain>;
  own: CxRider[];
  groups: CxGroup[];
  selectedId?: string;
  onSelect: (id: string) => void;
  choices: Choices;
  orders: CxOrders;
  clock: ReactNode;
  onChange: (choices: Choices) => void;
};

function Gauge({ value, kick }: { value: number; kick?: boolean }) {
  const name = kick ? "Accélération" : "Énergie";
  const percent = Math.floor(value);
  return <span className={css.gauge} role="meter" aria-label={name} title={name}
    aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} data-kick={!!kick}>
    <span>{kick ? "↗" : "⚡"}</span>
    <span><i style={{ width: value + "%" }} /></span>
    {percent} %
  </span>;
}

function TerrainPreview({ terrain, rider, course }: {
  terrain: ReturnType<typeof cxTerrain>;
  rider: CxRider;
  course: CxState["course"];
}) {
  const next = terrain.nextTick < CX_TICKS ? cxTerrain(course, terrain.nextTick) : null;
  function passage(part: typeof terrain) {
    const grade = part.grade ? " " + (part.grade > 0 ? "+" : "−") + Math.abs(part.grade) + " %" : "";
    return <>
      <strong>{part.label}{grade}</strong>
      <span>{cxTerrainStats(rider, part)}</span>
    </>;
  }
  return <div className={css.terrain}>
    <div role="group" aria-label="Passage actuel">{passage(terrain)}</div>
    {next && <>
      <b aria-hidden="true">→</b>
      <div role="group" aria-label="Prochain passage">{passage(next)}</div>
    </>}
  </div>;
}

function Tactics({ state, terrain, own, groups, selectedId, onSelect, choices, orders, clock, onChange }: ControlProps) {
  const { riders, standings, tick } = state;
  const squad = own.map((rider, bib) => {
    const index = standings.findIndex(s => s.id === rider.id);
    const pos = standings[index];
    const group = groups.find(g => g.members.some(s => s.id === rider.id))!;
    return { rider, index, pos, group, bib };
  });
  const { rider, pos, group, bib } = squad.find(entry => entry.rider.id === selectedId) ?? squad[0];
  const { id, teamId } = rider;
  const choice = choices[id];
  const action = choice?.action;
  const once = choice?.once?.action;
  const wheels = targetsFor(state, pos, teamId, "follow");
  const mates = targetsFor(state, pos, teamId, "protect");
  const picking = action === "protect" || action === "follow";
  const following = riders.find(r => r.id === (pos.protectedBy || pos.followingId));
  const sheltered = standings.find(s => s.protectedBy === id);
  const lost = riders.find(r => r.id === choice?.lostWheel);
  const reserve = pos.kick ?? pos.energy;

  function set(order: CxAction | null, effort?: number, target?: string) {
    onChange(choose(choices, id, tick, order, effort, target));
  }
  function limit(order: OrderAction) {
    return cxMaxEffort(order, pos.energy, rider, pos, tick);
  }
  function power(order: OrderAction) {
    return Math.min(choice?.efforts[order] ?? actions[order].effort, limit(order));
  }
  function slider(order: OrderAction) {
    const max = limit(order);
    return <label className={css.power}>
      <input type="range" min={0} max={max} value={power(order)} disabled={!max}
        aria-label={rider.name + " · Effort pour " + actions[order].label.toLowerCase()}
        onChange={event => onChange(preset(choices, id, order, event.target.valueAsNumber))} />
      <b>{power(order)} %</b>
    </label>;
  }
  function supportTaken(targetId: string) {
    return own.some(r => r.id !== id && choices[r.id]?.action === "protect" && choices[r.id]?.targetId === targetId);
  }
  const availableMate = mates.some(s => !supportTaken(s.id));
  const waiting = action === "protect" && choice.targetId && !canProtect(id, choice.targetId, choices);
  function riderButton({ rider, index, pos, bib }: typeof squad[number]) {
    const order = orders[rider.id];
    const intent = order?.action ?? pos.action;
    const key = intent === "place" || intent === "launch" ? "manage" : intent;
    const effort = order?.effort ?? (tick ? pos.effort : actions.manage.effort);
    return <button key={rider.id} aria-pressed={id === rider.id} onClick={() => onSelect(rider.id)}
      title={"Centrer la caméra sur " + rider.name}>
      <span className={css.bib} style={{ background: cxTags[bib] }}>{bib + 1}</span>
      <span className={css.summary}>
        <span><b>{rider.name}</b> <strong>{placing(index)}{gap(pos.time - standings[0].time)}</strong></span>
        <span>{!order && "IA · "}{key === "manage" ? "Position" : actions[key].label} {effort} %</span>
      </span>
      <span className={css.gauges}>
        <Gauge value={pos.energy} />
        <Gauge value={pos.kick ?? pos.energy} kick />
      </span>
    </button>;
  }
  return <div className={css.controls}>
    <div className={css.squad} role="group" aria-label="Mes coureurs">
      {groups.map(g => {
        // Keep bib order within the group even as the riders swap places.
        const members = squad.filter(entry => entry.group === g);
        if (!members.length) return null;
        return <div className={css.squadGroup} role="group" key={g.index} aria-label={"G" + (g.index + 1) + " · " + g.label}>
          <div className={css.groupHeading}>
            <GroupName group={g} />
            <span>{groupTime(g)}</span>
          </div>
          {members.map(riderButton)}
        </div>;
      })}
      <div className={css.legend}>
        <span>⚡ Énergie</span>
        <span>↗ Accélération</span>
      </div>
    </div>
    <section className={css.rider} aria-label={rider.name}>
      <div className={css.identity}>
        <span className={css.bib} style={{ background: cxTags[bib] }}>{bib + 1}</span>
        <b>{rider.name}</b>
        <span className={css.ratings}>TER {rider.ter} · REL {rider.rel}</span>
        <button aria-pressed={!action && !once} onClick={() => set(action || once ? null : "manage")}>Pilotage IA</button>
      </div>
      <div className={css.tactics}>
        <GroupName group={group} />
        <span>{groupTime(group)}</span>
        {clock}
        {following && <span>Dans la roue de {following.name}{pos.protectedBy && " · À l’abri"}</span>}
        {sheltered && <span>Protège {riders.find(r => r.id === sheltered.id)?.name}</span>}
        {lost && <b>Roue perdue · {lost.name}</b>}
      </div>
      <TerrainPreview terrain={terrain} rider={rider} course={state.course} />
      <div className={css.caption}><strong>Consigne continue</strong>{action && slider(action)}</div>
      <div className={css.orders} role="group" aria-label="Consigne continue">
        {continuous.map(key => <button key={key} aria-pressed={action === key}
          onClick={() => set(key)} disabled={
            (key === "protect" && !availableMate) || (key === "follow" && !wheels.length) || !limit(key)
          }>{actions[key].label}</button>)}
      </div>
      {picking && <label className={css.target}>
        {action === "protect" ? "Équipier à protéger" : "Roue à suivre"}
        <select value={choice.targetId ?? ""} onChange={event => set(action, undefined, event.target.value)}>
          <option disabled value="">Choisir un coureur</option>
          {(action === "protect" ? mates : wheels).map(s => {
            const target = riders.find(r => r.id === s.id)!;
            const taken = action === "protect" && supportTaken(s.id);
            return <option key={s.id} value={s.id} disabled={taken}>
              {target.name} · {target.teamName}{action === "follow" && target.teamId === teamId && " · Équipier"}
              {taken && " · Déjà protégé"}
            </option>;
          })}
        </select>
      </label>}
      <p className={css.muted}>
        {!action ? "L’IA décide. Choisis une consigne pour reprendre la main."
          : picking && !choice.targetId ? "Rythme géré en attendant ton choix."
          : waiting ? "Protection en attente pendant la manœuvre de ton équipier."
          : action === "follow" && power(action) < 30 ? <b>Effort insuffisant pour tenir la roue · 30 % minimum.</b>
          : action === "protect" && power(action) < 40 ? <b>Protection inactive · Effort minimum de 40 %.</b>
          : actions[action].hint}
        {!wheels.length ? <b> Seul dans ce groupe, aucune roue à suivre.</b>
          : !mates.length ? <span> Aucun équipier dans ce groupe.</span>
          : !availableMate && <span> Tous tes équipiers sont déjà protégés.</span>}
        {action && limit(action) < 100 && <b> Effort limité à {limit(action)} %.</b>}
        {pos.prepared && <b> Bien placé pour la suite.</b>}
      </p>
      <div className={css.caption}>
        <strong>Action ponctuelle</strong>
        {once ? <button onClick={() => set(once)}>Annuler</button> : <span>Une seule fois</span>}
      </div>
      <div className={css.instant} role="group" aria-label="Action ponctuelle">
        {instant.map(key => <div key={key}>
          <button aria-pressed={once === key} title={actions[key].hint} onClick={() => set(key)}
            disabled={!limit(key) || (key === "attack" && pos.burst) || (key === "respond" && !wheels.length)}>
            {actions[key].label}
          </button>
          {slider(key)}
        </div>)}
      </div>
      <p className={css.muted}>
        {reserve < 6 ? <b>Réserve d’accélération insuffisante · 6 % minimum.</b>
          : once ? <><b>{actions[once].label} · {power(once)} %</b> {actions[once].hint}</>
          : "Après l’action, la consigne précédente reprend."}
        {pos.burst && <b> Nouvelle attaque au prochain secteur.</b>}
      </p>
    </section>
  </div>;
}

// Read the tab's plan only when opening a room. React uses the server's pending
// orders during hydration, before allowing new commands to be sent.
const noSubscription = () => () => {};
function savedPlan(key?: string) {
  try { return key ? sessionStorage.getItem(key) : null; }
  catch { return null; }
}

export function RaceRoom({ initial, name, teamId, live, exit }: RoomProps) {
  const [practice, setPractice] = useState(initial);
  const [next, setNext] = useState(0);
  const [picked, setChoices] = useState<Choices>();
  const [selectedId, setSelectedId] = useState<string>();
  const [tracking, setTracking] = useState(false);
  const id = live?.race.id;
  const storageKey = id && "cx:plan:" + teamId + ":" + id;
  const saved = useSyncExternalStore(noSubscription, () => picked ? null : savedPlan(storageKey), () => undefined);
  const loaded = !storageKey || saved !== undefined;
  const state = live ? initial : practice;
  const { tick, riders, standings } = state;
  const done = tick >= CX_TICKS;
  const own = riders.filter(r => r.teamId === teamId);
  const focused = !done && tracking ? own.find(r => r.id === selectedId) : undefined;
  function selectRider(riderId: string) {
    setSelectedId(riderId);
    setTracking(true);
  }
  const groups = cxGroups(standings);
  const choices = picked ? reconcileChoices(state, teamId, picked)
    : restoreChoices(state, teamId, live?.race.myOrders, saved);
  if (loaded && choices !== picked) setChoices(choices);
  const running = !done && (!!live || !!next);
  const sector = Math.floor(Math.min(CX_TICKS - 1, tick) / 4) % 4;
  const terrain = cxTerrain(state.course, Math.min(tick, CX_TICKS - 1));
  const leader = riders.find(r => r.id === standings[0].id);
  const orders = teamOrders(state, teamId, choices);
  const active = Object.keys(choices).length > 0;
  const payload = JSON.stringify(orders);
  const send = live?.request;
  const until = live ? live.race.start + (tick + 1) * CX_TICK_MS : next;
  const clock = running && <Countdown until={until} now={live?.now ?? Date.now} />;
  useEffect(() => {
    if (!loaded || !storageKey) return;
    try {
      if (done) sessionStorage.removeItem(storageKey);
      else if (active) sessionStorage.setItem(storageKey, JSON.stringify(choices));
    } catch { /* Continue with in-memory choices. */ }
  }, [loaded, storageKey, done, active, choices]);

  // Send once per live tick and whenever a DS changes a command. Slider
  // gestures are coalesced. Poll responses do not trigger duplicate commands.
  useEffect(() => {
    if (!loaded || !active || done || !send || !id) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void send({ kind: "orders", raceId: id, tick, orders: JSON.parse(payload) }, controller.signal);
    }, 90);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loaded, active, done, send, id, tick, payload]);

  const advance = useEffectEvent(() => {
    setPractice(stepCx(state, orders));
    setNext(Date.now() + CX_TICK_MS);
  });
  useEffect(() => {
    if (live || !running) return;
    const timer = setTimeout(advance, Math.max(0, next - Date.now()));
    function leave() {
      if (document.hidden) setNext(0);
    }
    document.addEventListener("visibilitychange", leave);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", leave);
    };
  }, [live, running, next]);

  function finishSector() {
    let result = state;
    let activeChoices = choices;
    for (let i = 4 - tick % 4; i > 0; i--) {
      result = stepCx(result, teamOrders(result, teamId, activeChoices));
      activeChoices = reconcileChoices(result, teamId, activeChoices);
    }
    setChoices(activeChoices);
    setPractice(result);
    setNext(running ? Date.now() + CX_TICK_MS : 0);
  }

  return <>
    <div className={css.heading}>
      <div>
        <small>{!live ? "Essai solo" : done ? "Résultats" : "En direct"} · {name}</small>
        <h2>{done ? "Arrivée" : "Tour " + (1 + Math.floor(tick / 16)) + " / 6"}</h2>
      </div>
      {clock}
    </div>
    <div className={css.stage}>
      <div className={css.art} data-racing={!done && !!own.length}>
        <CyclocrossScene riders={riders} standings={standings} teamId={teamId} running={running} sector={sector}
          focusedId={focused?.id} grade={terrain.grade} />
        {focused ? <>
          <span className={css.tracking} style={{ background: cxTags[own.indexOf(focused)] }}>
            {own.indexOf(focused) + 1} · {focused.name}
          </span>
          <button className={css.overview} onClick={() => setTracking(false)}>Vue d’ensemble</button>
        </> : <span>{done ? "Victoire" : "En tête"} · {leader?.name}</span>}
      </div>
      {!done && <GroupRibbon groups={groups} own={own} focusedId={focused?.id} />}
      <div className={css.sectors}>{sectors.map((label, i) =>
        <span key={label} aria-current={sector === i && !done}>
            {done || i < sector ? "✓ " : sector === i ? "▸ " : ""}{!done && sector === i ? terrain.label : label}
        </span>)}
      </div>
      <div role="status" className={css.comment}>{state.news}</div>
      {!done && !!own.length && <Tactics state={state} terrain={terrain} own={own} groups={groups} choices={choices}
        selectedId={selectedId} onSelect={selectRider} orders={orders} clock={clock} onChange={setChoices} />}
    </div>
    {!live && <div className={css.footer}>
      {!done && <>
        <button className={css.cta} onClick={() => setNext(running ? 0 : Date.now() + CX_TICK_MS)}>
          {running ? "Pause" : tick ? "Reprendre" : "Lancer le direct"}
        </button>
        <button onClick={finishSector}>Jouer ce secteur →</button>
      </>}
      <button onClick={exit}>{done ? "Nouvel essai" : "Quitter l’essai"}</button>
    </div>}
    <details className={css.details} open={done || !own.length}>
      <summary>Classement de la manche</summary>
      {standings.map(({ id, time }, index) => {
        const rider = riders.find(r => r.id === id)!;
        const points = done && live && !rider.teamId.startsWith("bot-") ? cxPoints(index + 1) : 0;
        const group = !done && groups.find(g => g.members[0].id === id);
        return <Fragment key={id}>
          {group && <div className={css.groupRow}>
            <GroupName group={group} />
            <span>{group.members.length} · {groupTime(group)}</span>
          </div>}
          <div className={css.row} data-own={teamId === rider.teamId}>
            <div>
              <strong>{index + 1}. {rider.name}</strong>
              <small>{rider.teamName}{rider.teamId.startsWith("bot-") ? " · IA" : ""}</small>
            </div>
            <span>{index ? gap(time - standings[0].time) || "m.t." : done ? "Victoire" : "En tête"}
              {points > 0 && <b> · {points} pts</b>}
            </span>
          </div>
        </Fragment>;
      })}
    </details>
  </>;
}
