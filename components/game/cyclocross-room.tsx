"use client";

import { Fragment, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { cxPoints, stepCx } from "@/lib/game/cyclocross-engine";
import { cxGroups, type CxGroup } from "@/lib/game/cyclocross-groups";
import { TerrainPreview } from "./cyclocross-terrain-preview";
import { CX_SECTORS, cxSectorIndex, cxTerrain } from "@/lib/game/cyclocross-terrain";
import {
  CX_TICKS, CX_TICK_MS, CX_LAP_TICKS, CX_SECTOR_TICKS, CX_SPRINT_TICKS,
  type CxOrders, type CxRace, type CxRequest, type CxRider, type CxStanding, type CxState,
} from "@/lib/game/cyclocross-types";
import {
  actions, choose, teamOrders, type Choices,
} from "./cyclocross-model";
import { assistedChoices, cxPlanKey, restoreControls, updateControls, type CxControls } from "./cyclocross-assist";
import { CxTeamPlan, savedPlan } from "./cyclocross-team-plan";
import { CxBatchCommands } from "./cyclocross-batch-commands";
import { CxCommands } from "./cyclocross-commands";
import { cxSignal, CxSignalLabel } from "./cyclocross-signals";
import { cxFinishPlan, type CxFinishPlayback } from "./cyclocross-finish";
import { CxTrend, cxRemember } from "./cyclocross-trend";
import { cxGap, cxGroupEffort, GroupGaps } from "./cyclocross-gaps";
import { cxKitSource } from "./cyclocross-kit";
import { CyclocrossScene, CxTeamKits, cxTags } from "./cyclocross-scene";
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

const laps = CX_TICKS / CX_LAP_TICKS;
const gap = (seconds: number) => seconds < 0.05 ? "" : cxGap(seconds);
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

function SharedTurn({ group, pos }: { group: CxGroup; pos: CxStanding }) {
  // Two groups can have just merged. Only the engine knows which riders
  // worked together. Prefer the selected rider's own turn when available.
  const shared = (s: CxStanding) => s.action === "pull" && (s.relayCount ?? 0) > 1;
  const turn = shared(pos) ? pos : group.members.find(shared);
  if (!turn) return null;
  const teams = turn.relayTeams ?? 0;
  const saving = turn === pos ? Math.round(pos.relaySaving ?? 0) : 0;
  return <span className={css.sharedTurn}>
    <span data-mixed={teams > 1}>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none"
        stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75">
        <path d="M2 5h12l-3-3m3 3-3 3m3 3H2l3-3m-3 3 3 3" />
      </svg>
      {turn.relayCount} relayeurs{teams > 0 && <> · {teams} {teams === 1 ? "équipe" : "équipes"}</>}
    </span>
    {saving > 0 && <strong title="Énergie économisée au dernier relais de ce coureur.">
      Coût du relais −{saving} %
    </strong>}
  </span>;
}

// Only animate the transition out of a running race. A returning DS gets
// the full result immediately and can opt into the same local playback.
function useFinish(done: boolean, standings: CxState["standings"], view: RefObject<HTMLDivElement | null>) {
  const [arrival, setArrival] = useState({ startedAt: 0, count: 0, complete: done });
  const plan = useMemo(() => done ? cxFinishPlan(standings) : [], [done, standings]);
  const replay = useCallback(() => {
    const track = view.current;
    if (track && track.getBoundingClientRect().top < 0 && track.getBoundingClientRect().bottom > 0) {
      track.scrollIntoView({ block: "start", behavior: "instant" });
    }
    setArrival({ startedAt: performance.now(), count: 0, complete: false });
  }, [view]);
  const playing = done && !arrival.complete;
  useEffect(() => {
    if (!playing || arrival.startedAt) return;
    const frame = requestAnimationFrame(replay);
    return () => cancelAnimationFrame(frame);
  }, [playing, arrival.startedAt, replay]);
  const onProgress = useCallback((count: number, complete: boolean) => {
    setArrival(previous => previous.complete || (previous.count === count && !complete)
      ? previous : { ...previous, count, complete });
  }, []);
  const finish = useMemo<CxFinishPlayback | undefined>(() => playing && arrival.startedAt
    ? { plan, startedAt: arrival.startedAt, onProgress } : undefined,
    [plan, playing, arrival.startedAt, onProgress]);
  // A missing canvas or a hidden, zero-sized container must never hold back results.
  useEffect(() => {
    if (!finish) return;
    const timer = setTimeout(() => onProgress(standings.length, true),
      (finish.plan.at(-1)?.crossingMs ?? 0) + 4000);
    return () => clearTimeout(timer);
  }, [finish, onProgress, standings.length]);
  return { finish, playing, count: playing ? arrival.count : standings.length,
    replay, skip: () => onProgress(standings.length, true) };
}

function useSecondsLeft(until: number, now: () => number, max: number) {
  const [seconds, setSeconds] = useState(max);
  useEffect(() => {
    if (!until) return;
    const clock = () => setSeconds(Math.max(0, Math.min(max, Math.ceil((until - now()) / 1000))));
    clock();
    const id = setInterval(clock, 160);
    return () => clearInterval(id);
  }, [until, now, max]);
  return until ? Math.min(seconds, max) : max;
}

function SectorClock({ tick, next, now }: { tick: number; next: number; now: () => number }) {
  const ticks = CX_SECTOR_TICKS - tick % CX_SECTOR_TICKS;
  const boundary = next ? next + (ticks - 1) * CX_TICK_MS : 0;
  const seconds = useSecondsLeft(boundary, now, ticks * CX_TICK_MS / 1000);
  return <strong className={css.sectorClock} data-soon={seconds <= 5} title="Temps avant la fin du tronçon">
    <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" />
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="3" transform="rotate(-90 10 10)"
        strokeDasharray={100 * seconds * 1000 / (CX_SECTOR_TICKS * CX_TICK_MS) + " 100"} pathLength="100" />
    </svg>
    <span>Tronçon</span> {seconds} s
  </strong>;
}

// Progress is global, even when tracking a rider behind the leader. Only the
// countdown interpolates between confirmed steps. Group gaps stay separate.
function RaceProgress({ tick, next, now }: { tick: number; next: number; now: () => number }) {
  const remaining = Math.max(0, CX_TICKS - tick);
  const finish = next && remaining ? next + (remaining - 1) * CX_TICK_MS : 0;
  const seconds = useSecondsLeft(finish, now, remaining * CX_TICK_MS / 1000);
  const timer = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const lap = 1 + Math.floor(tick / CX_LAP_TICKS);
  const label = !remaining ? "Arrivée" : remaining <= CX_SPRINT_TICKS ? "Sprint final" :
    lap === laps ? "Dernier tour" : "Tour " + lap + "/" + laps;
  const progress = 100 * (1 - remaining / CX_TICKS);
  return <div className={css.raceProgress} data-final={lap >= laps} data-sprint={remaining > 0 && remaining <= CX_SPRINT_TICKS}>
    <b>{label}</b>
    <div role="progressbar" aria-label="Progression de la course" aria-valuenow={Math.floor(progress)}
      aria-valuetext={label + " · " + Math.floor(progress) + " %"}>
      <i style={{ width: progress + "%" }} />
      {Array.from({ length: laps - 1 }, (_, i) =>
        <span key={i} style={{ left: (i + 1) * 100 / laps + "%" }} />)}
    </div>
    <time role="timer" aria-label="Temps avant l’arrivée" dateTime={"PT" + seconds + "S"}>
      {!!remaining && <span>Reste</span>}{remaining && !seconds ? "Calcul…" : timer}
    </time>
  </div>;
}

type ControlProps = {
  state: CxState;
  history: ReturnType<typeof cxRemember>;
  own: CxRider[];
  groups: CxGroup[];
  selectedId?: string;
  onSelect: (id: string) => void;
  choices: Choices;
  orders: CxOrders;
  clock: ReactNode;
  controls: CxControls;
  setControls: (value: CxControls) => void;
  live: boolean;
};

function Gauge({ value, kick, detailed }: { value: number; kick?: boolean; detailed?: boolean }) {
  const name = kick ? "Réserve d’attaque" : "Énergie CX";
  const percent = Math.floor(value);
  // The energy warning is advisory. At less than 6% reserve the engine blocks bursts.
  const threshold = kick ? 6 : 20;
  const low = value < threshold;
  return <span className={detailed ? css.detailGauge : css.gauge} role="meter" aria-label={name} title={name}
    data-low={low} aria-valuetext={percent + " %" + (low ? " · Faible" : "")}
    aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} data-kick={!!kick}>
    <span>{detailed ? name : kick ? "↗" : "⚡"}</span>
    <b>{percent} %</b>
    <span className={css.track}>
      <i style={{ width: value + "%" }} />
      {detailed && <i className={css.threshold} style={{ left: threshold + "%" }} />}
    </span>
  </span>;
}

function Tactics({ state, history, own, groups, selectedId, onSelect, choices, orders, clock, controls, setControls, live }: ControlProps) {
  const manual = "manual" in controls;
  const onChange = (next: Choices) => setControls({ manual: next });
  const { riders, standings, tick } = state;
  const [checked, setChecked] = useState<string[]>([]);
  const selected = own.filter(r => checked.includes(r.id));
  const multi = manual && selected.length > 1;
  function select(ids: string[]) {
    setChecked(ids);
    if (ids.length === 1 || (ids.length && !ids.includes(selectedId ?? own[0].id))) onSelect(ids[0]);
  }
  function focus(id: string) {
    setChecked([]);
    onSelect(id);
  }
  const squad = own.map((rider, bib) => {
    const index = standings.findIndex(s => s.id === rider.id);
    const pos = standings[index];
    const group = groups.find(g => g.members.some(s => s.id === rider.id))!;
    return { rider, index, pos, group, bib };
  });
  const defaultId = manual ? undefined : controls.plan?.leaderId;
  const { rider, pos, group, bib } = squad.find(entry => entry.rider.id === (selectedId ?? defaultId)) ?? squad[0];
  const pace = cxGroupEffort(group);
  const { id, teamId } = rider;
  const kit = useContext(CxTeamKits)?.[teamId];
  const shirt = cxKitSource(kit?.imagePath);
  const sponsors = [kit?.sponsorName, kit?.partner?.name].filter(Boolean).join(" · ");
  const choice = choices[id];
  const action = choice?.action;
  const once = choice?.once?.action;
  const following = riders.find(r => r.id === (pos.protectedBy || pos.followingId));
  const sheltered = standings.find(s => s.protectedBy === id);
  const lost = riders.find(r => r.id === choice?.lostWheel);
  const reserve = pos.kick ?? pos.energy;

  function riderButton({ rider, index, pos, bib }: typeof squad[number]) {
    const order = orders[rider.id];
    const isLeader = !manual && controls.plan?.leaderId === rider.id;
    const signal = cxSignal(pos);
    const queued = choices[rider.id]?.next;
    const intent = order?.action ?? pos.action;
    const key = intent === "place" || intent === "launch" ? "manage" : intent;
    const effort = order?.effort ?? (tick ? pos.effort : actions.manage.effort);
    const marked = manual && checked.includes(rider.id);
    return <div key={rider.id} className={css.squadRow} data-marked={marked}>
      {manual && own.length > 1 && <label className={css.checkRider}>
        <input type="checkbox" checked={marked} aria-label={"Sélectionner " + rider.name}
          onChange={() => select(marked ? checked.filter(key => key !== rider.id) : [...checked, rider.id])} />
      </label>}
      <button aria-pressed={!multi && id === rider.id} onClick={() => focus(rider.id)}
      title={"Centrer la caméra sur " + rider.name}>
      <span className={css.bib} style={{ background: cxTags[bib] }}>{bib + 1}</span>
      <span className={css.summary}>
        <span><b>{rider.name}</b> <strong>{placing(index)}{gap(pos.time - standings[0].time)}</strong></span>
        <span>
          {isLeader && <strong>★ Leader · </strong>}
          {signal && <CxSignalLabel signal={signal} />}
          {!order && "IA · "}{key === "manage" ? "Position" : order?.action === "attack" ? "Attaque prévue"
            : order?.action === "respond" ? "Contre prévu" : actions[key].label} {effort} %
          {queued && <em> → {actions[queued.action].label} {queued.effort} %</em>}
        </span>
      </span>
      <span className={css.gauges}>
        <Gauge value={pos.energy} />
        <Gauge value={pos.kick ?? pos.energy} kick />
      </span>
      </button>
    </div>;
  }
  return <div className={css.controls} data-manual={manual}>
    <CxTeamPlan controls={controls} own={own} state={state} live={live}
      onFocus={focus} onChange={value => { setChecked([]); setControls(value); }} />
    <div className={css.squad} role="group" aria-label="Mes coureurs">
      {manual && own.length > 1 && <label className={css.selectTeam}>
        <input type="checkbox" checked={selected.length === own.length}
          ref={node => { if (node) node.indeterminate = !!selected.length && selected.length < own.length; }}
          onChange={event => select(event.target.checked ? own.map(r => r.id) : [])} />
        <span>Toute l’équipe</span>
        <b>Consignes groupées · {selected.length}/{own.length}</b>
      </label>}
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
        <span>⚡ Énergie CX</span>
        <span>↗ Réserve d’attaque</span>
      </div>
      {!manual && <details className={css.abilities}>
        <summary>Aptitudes par terrain · {rider.name}</summary>
        <TerrainPreview own={own} onSelect={focus} tick={tick} rider={rider} course={state.course} />
      </details>}
    </div>
    {manual && (multi ? <CxBatchCommands key={selected.map(r => r.id).join(":")} state={state} teamId={teamId}
      ids={selected.map(r => r.id)} choices={choices} onChange={onChange} clock={clock}
      onClear={() => setChecked([])} /> : <section className={css.rider} aria-label={rider.name}>
      <div className={css.identity}>
        <span className={css.riderBadge} style={shirt ? { backgroundImage: "url(" + shirt + ")" } : undefined}>
          <span className={css.bib} style={{ background: cxTags[bib] }}>{bib + 1}</span>
        </span>
        <b>{rider.name}{sponsors && <small title={sponsors}>{sponsors}</small>}</b>
        <button aria-pressed={!action && !once} onClick={() => onChange(choose(choices, id, tick, action || once ? null : "manage"))}>Pilotage IA</button>
      </div>
      <div className={css.tactics}>
        <GroupName group={group} />
        <span>{groupTime(group)}</span>
        {pace.effort > 0 && <span className={css.tempo} data-hot={pace.effort >= 90}>
          {pace.relay ? "» Relais" : pace.source === "solo" ? "Solo" : pace.source === "group" ? "Groupe" : "1er"} {pace.effort} %
        </span>}
        <SharedTurn group={group} pos={pos} />
        {following && <span>Dans la roue de {following.name}{pos.protectedBy && " · À l’abri"}</span>}
        {sheltered && <span>Protège {riders.find(r => r.id === sheltered.id)?.name}</span>}
        {lost && <b>Roue perdue · {lost.name}</b>}
      </div>
      <div className={css.condition}>
        <Gauge value={pos.energy} detailed />
        <Gauge value={reserve} kick detailed />
      </div>
      <CxTrend history={history} id={id} course={state.course} />
      <TerrainPreview own={own} onSelect={focus} tick={tick} rider={rider} course={state.course} />
      {pos.dropping && <div className={css.warning} role="status">
        <CxSignalLabel signal="drop" />
        {pos.energy < 1 ? "Énergie épuisée." : "Augmente l’effort avant la fin du tronçon."}
      </div>}
      {pos.attacking && <div className={css.warning} role="status">
        <CxSignalLabel signal="attack" />
        Les autres DS peuvent encore contrer.
      </div>}
      <CxCommands key={id} state={state} rider={rider} pos={pos} choices={choices} onChange={onChange} clock={clock} />
    </section>)}
  </div>;
}

// Read the tab's plan only when opening a room. React uses the server's pending
// orders during hydration, before allowing new commands to be sent.
const noSubscription = () => () => {};

export function RaceRoom({ initial, name, teamId, live, exit }: RoomProps) {
  const [practice, setPractice] = useState(initial);
  const [next, setNext] = useState(0);
  const [picked, setControls] = useState<CxControls>();
  const [selectedId, setSelectedId] = useState<string>();
  const [tracking, setTracking] = useState(false);
  const [groupAnchor, setGroupAnchor] = useState<string>();
  const id = live?.race.id;
  const storageKey = id && cxPlanKey(teamId, id);
  const saved = useSyncExternalStore(noSubscription, () => picked ? null : savedPlan(storageKey), () => undefined);
  const loaded = !storageKey || saved !== undefined;
  const state = live ? initial : practice;
  const { tick, riders, standings } = state;
  const [history, setHistory] = useState(() => cxRemember([], state));
  if (history.at(-1)?.tick !== tick) setHistory(cxRemember(history, state));
  const done = tick >= CX_TICKS;
  const stage = useRef<HTMLDivElement>(null);
  const arrival = useFinish(done, standings, stage);
  const last = arrival.playing && arrival.count ? standings[arrival.count - 1] : undefined;
  const own = riders.filter(r => r.teamId === teamId);
  const focused = !done && tracking ? own.find(r => r.id === selectedId) : undefined;
  function selectRider(riderId: string) {
    setGroupAnchor(undefined);
    setSelectedId(riderId);
    setTracking(true);
  }
  const groups = cxGroups(standings);
  // Follow the group leader by identity across merges and renumbering.
  // Looking at the opposition never changes which rider receives commands.
  const camera = !done && groupAnchor ? groups.find(g => g.members.some(s => s.id === groupAnchor)) : undefined;
  const target = camera ? groupAnchor : focused?.id;
  function focusGroup(group: CxGroup) {
    setTracking(false);
    setGroupAnchor(group.members[0].id);
  }
  function overview() {
    setTracking(false);
    setGroupAnchor(undefined);
  }
  const controls = picked ? updateControls(state, teamId, picked)
    : restoreControls(state, teamId, live?.race.myOrders, saved);
  if (loaded && controls !== picked) setControls(controls);
  const choices = assistedChoices(state, teamId, controls);
  const running = !done && (!!live || !!next);
  const sector = cxSectorIndex(tick);
  const terrain = cxTerrain(state.course, Math.min(tick, CX_TICKS - 1));
  const leader = riders.find(r => r.id === standings[0].id);
  const orders = teamOrders(state, teamId, choices);
  const payload = JSON.stringify(orders);
  const sentTick = useRef<number | undefined>(undefined);
  const pending = !!live && !!Object.keys(live.race.myOrders ?? {}).length;
  const send = live?.request;
  const until = live ? live.race.start + (tick + 1) * CX_TICK_MS : next;
  const clock = !done && <SectorClock tick={tick} next={running ? until : 0} now={live?.now ?? Date.now} />;
  useEffect(() => {
    if (!loaded || !storageKey) return;
    try {
      if (done || ("plan" in controls && !controls.plan)) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify("manual" in controls ? controls.manual : controls));
    } catch { /* Continue with in-memory choices. */ }
  }, [loaded, storageKey, done, controls]);

  // Send once per live tick and whenever a DS changes a command. Slider
  // gestures are coalesced. Poll responses do not trigger duplicate commands.
  useEffect(() => {
    if (!loaded || done || !own.length || !send || !id) return;
    if (payload === "{}" && !pending && sentTick.current !== tick) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      sentTick.current = tick;
      void send({ kind: "orders", raceId: id, tick, orders: JSON.parse(payload) }, controller.signal);
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loaded, own.length, done, send, id, tick, payload, pending]);

  const advance = useEffectEvent((now: number) => {
    setPractice(stepCx(state, orders));
    setNext(now + CX_TICK_MS);
  });
  useEffect(() => {
    if (live || !running) return;
    const timer = setTimeout(() => advance(Date.now()), Math.max(0, next - Date.now()));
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
    let current = controls;
    let frames = history;
    for (let i = CX_SECTOR_TICKS - tick % CX_SECTOR_TICKS; i > 0; i--) {
      result = stepCx(result, teamOrders(result, teamId, assistedChoices(result, teamId, current)));
      frames = cxRemember(frames, result);
      current = updateControls(result, teamId, current);
    }
    setHistory(frames);
    setControls(current);
    setPractice(result);
    setNext(running ? Date.now() + CX_TICK_MS : 0);
  }

  return <>
    <div className={css.heading}>
      <div>
        <small>{!live ? "Essai solo" : done ? "Résultats" : "En direct"} · {name}</small>
        <h2>{done ? "Arrivée" : "Tour " + (1 + Math.floor(tick / CX_LAP_TICKS)) + " / " + laps}</h2>
      </div>
      {clock}
    </div>
    <div className={css.stage} ref={stage}>
      <div className={css.art} data-racing={arrival.playing || (!done && !!own.length)}>
        <CyclocrossScene riders={riders} standings={standings} teamId={teamId} running={running} sector={sector}
          focusedId={target} groupFocus={!!camera} grade={terrain.grade} tick={tick} next={running ? until : 0}
          now={live?.now ?? Date.now} course={state.course} finish={arrival.finish} />
        {done ? <>
          <span className={css.tracking}>
            {arrival.playing ? "Arrivée · " + arrival.count + "/" + riders.length : "Victoire · " + leader?.name}
          </span>
          <button className={css.overview} onClick={arrival.playing ? arrival.skip : arrival.replay}>
            {arrival.playing ? "Voir le classement" : "Revoir l’arrivée"}
          </button>
        </> : camera || focused ? <>
          {camera ? <span className={css.tracking}><GroupName group={camera} /> · {groupTime(camera)}</span> :
          focused && <span className={css.tracking} style={{ background: cxTags[own.indexOf(focused)] }}>
            {own.indexOf(focused) + 1} · {focused.name}
          </span>}
          <button className={css.overview} onClick={overview}>Vue d’ensemble</button>
        </> : <span>En tête · {leader?.name}</span>}
        {!done && <span className={css.finishCamera}>Caméra d’arrivée</span>}
        <RaceProgress tick={tick} next={running ? until : 0} now={live?.now ?? Date.now} />
      </div>
      {!done && <GroupGaps groups={groups} own={own} focusedId={target ?? selectedId ?? own[0]?.id}
        onFocusGroup={focusGroup} />}
      {!done && <div className={css.sectors}>{CX_SECTORS.map((label, i) =>
        <span key={label} aria-current={sector === i}>
          {i < sector ? "✓ " : sector === i ? "▸ " : ""}{label}
          {sector === i && terrain.label !== label && <small>{terrain.label}{terrain.grade ? " " + (terrain.grade > 0 ? "+" : "−") + Math.abs(terrain.grade) + " %" : ""}</small>}
        </span>)}
      </div>}
      {arrival.playing ? <div className={css.passages}>
        {last ? <>
          <strong>{placing(arrival.count - 1)}</strong>
          <b>{riders.find(r => r.id === last.id)?.name}</b>
          <span>{arrival.count === 1 ? "Victoire" : gap(last.time - standings[0].time) || "m.t."}</span>
        </> : <b>Sur la ligne…</b>}
      </div> : <div role="status" className={css.comment}>{state.news}</div>}
      {!done && !!own.length && <Tactics history={history} state={state} own={own} groups={groups} choices={choices}
        selectedId={selectedId} onSelect={selectRider} orders={orders} clock={clock}
        controls={controls} setControls={setControls} live={!!live} />}
      <details className={css.details} open={done || !own.length}
        aria-label={done ? "Classement à l’arrivée" : undefined}>
        <summary>Classement de la manche</summary>
        {standings.slice(0, arrival.count).map(({ id, time }, index) => {
          const rider = riders.find(r => r.id === id)!;
          const points = done && live && !rider.teamId.startsWith("bot-") ? cxPoints(index + 1) : 0;
          const group = !done && groups.find(g => g.members[0].id === id);
          return <Fragment key={id}>
            {group && <div className={css.groupRow}>
              <GroupName group={group} />
              <span>{group.members.length} · {groupTime(group)}</span>
            </div>}
            <div className={css.row} data-place={done ? index + 1 : undefined} data-own={teamId === rider.teamId}>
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
  </>;
}
