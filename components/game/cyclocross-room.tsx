"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { cxMaxEffort, cxPoints, stepCx } from "@/lib/game/cyclocross-engine";
import {
  CX_TICKS, CX_TICK_MS, type CxAction, type CxRace, type CxRequest, type CxState,
} from "@/lib/game/cyclocross-types";
import { actions, actionKeys, choose, teamOrders, type Choices } from "./cyclocross-model";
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

export function RaceRoom({ initial, name, teamId, live, exit }: RoomProps) {
  const [practice, setPractice] = useState(initial);
  const [next, setNext] = useState(0);
  const [choices, setChoices] = useState<Choices>(() => {
    let current: Choices = {};
    for (const [id, order] of Object.entries(live?.race.myOrders ?? {})) {
      current = choose(current, id, initial.tick, order.action, order.effort);
    }
    return current;
  });
  const state = live ? initial : practice;
  const { tick, riders, standings } = state;
  const done = tick >= CX_TICKS;
  const own = riders.filter(r => r.teamId === teamId);
  const running = !done && (!!live || !!next);
  const sector = Math.floor(Math.min(CX_TICKS - 1, tick) / 4) % 4;
  const leader = riders.find(r => r.id === standings[0].id);
  const orders = teamOrders(state, teamId, choices);
  const active = Object.keys(choices).length > 0;
  const payload = JSON.stringify(orders);
  const id = live?.race.id;
  const send = live?.request;
  const until = live ? live.race.start + (tick + 1) * CX_TICK_MS : next;

  useEffect(() => {
    if (!id) return;
    function leave() {
      if (document.hidden) setChoices({});
    }
    document.addEventListener("visibilitychange", leave);
    return () => document.removeEventListener("visibilitychange", leave);
  }, [id]);

  // Send once per live tick and whenever a DS changes a command. Slider
  // gestures are coalesced. Poll responses do not trigger duplicate commands.
  useEffect(() => {
    if (!active || done || !send || !id) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void send({ kind: "orders", raceId: id, tick, orders: JSON.parse(payload) }, controller.signal);
    }, 90);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, done, send, id, tick, payload]);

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
    for (let i = 4 - tick % 4; i > 0; i--) result = stepCx(result, teamOrders(result, teamId, choices));
    setPractice(result);
    setNext(running ? Date.now() + CX_TICK_MS : 0);
  }

  return <>
    <div className={css.heading}>
      <div>
        <small>{!live ? "Essai solo" : done ? "Résultats" : "En direct"} · {name}</small>
        <h2>{done ? "Arrivée" : "Tour " + (1 + Math.floor(tick / 16)) + " / 6"}</h2>
      </div>
      {running && <Countdown until={until} now={live?.now ?? Date.now} />}
    </div>
    <div className={css.art}>
      <CyclocrossScene riders={riders} standings={standings} teamId={teamId} running={running} sector={sector} />
      <span>{done ? "Victoire" : "En tête"} · {leader?.name}</span>
    </div>
    <div className={css.sectors}>{sectors.map((label, i) =>
      <span key={label} aria-current={sector === i && !done}>
        {done || i < sector ? "✓ " : sector === i ? "▸ " : ""}{label}
      </span>)}
    </div>
    <div role="status" className={css.comment}>{state.news}</div>
    {!done && <div className={css.controls}>
      {own.map((rider, i) => {
        const index = standings.findIndex(s => s.id === rider.id);
        const pos = standings[index];
        const order = orders[rider.id];
        const manual = !!order;
        const action = order?.action ?? pos.action;
        const effort = order?.effort ?? (tick ? pos.effort : actions.manage.effort);
        const limit = cxMaxEffort(action, pos.energy, rider, pos, tick);
        const mate = own[1 - i];
        const mateOrder = mate && orders[mate.id];
        const companion = standings.find(s => s.id === mate?.id);
        const distance = companion ? Math.abs(companion.time - pos.time) : Infinity;
        const helping = mateOrder && ["protect", "launch"].includes(mateOrder.action);

        function set(action: CxAction | null, effort?: number) {
          setChoices(c => choose(c, rider.id, tick, action, effort));
        }
        return <section className={css.rider} aria-label={rider.name} key={rider.id}>
          <div className={css.identity}>
            <span className={css.bib} style={{ background: cxTags[i] }}>{i + 1}</span>
            <div>
              <b>{rider.name}</b>
              <span className={css.ratings}>TER {rider.ter} · REL {rider.rel}</span>
            </div>
            <strong>{placing(index)}{gap(pos.time - standings[0].time)}</strong>
            <span className={css.energy}>
              <span aria-label="Énergie">⚡ {Math.ceil(pos.energy)} %</span>
              <span><i style={{ width: pos.energy + "%", background: pos.energy < 20 ? "#ba4c21" : "#248765" }} /></span>
            </span>
          </div>
          <div className={css.power}>
            <label htmlFor={"effort-" + rider.id}>{actions[action].label} <b>{effort} %</b></label>
            <input id={"effort-" + rider.id} aria-label={rider.name + " · Effort pour " + actions[action].label.toLowerCase()}
              type="range" min={0} max={100} value={effort}
              onChange={event => set(manual ? action : "manage", event.target.valueAsNumber)} />
            <button aria-pressed={!manual} onClick={() => set(manual ? null : "manage")}>Pilotage IA</button>
          </div>
          <div className={css.orders} role="group" aria-label={"Consignes à " + rider.name}>
            {actionKeys.map(key => <button key={key} aria-pressed={manual && key === action}
              onClick={() => set(key)} disabled={
                (key === "attack" && pos.burst) || (key === "protect" && (distance > 3 || !!helping))
                || (key === "launch" && (distance > 5 || !!helping)) || !cxMaxEffort(key, pos.energy, rider, pos, tick)
              }>{actions[key].label}</button>)}
          </div>
          <p className={css.muted}>
            {manual ? actions[action].hint : "L’IA décide. Choisis une consigne pour reprendre la main."}
            {manual && limit < 100 && <b> Effort limité à {limit} %.</b>}
            {pos.prepared && <b> Bien placé pour la suite.</b>}
          </p>
        </section>;
      })}
    </div>}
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
        return <div key={id} className={css.row} data-own={teamId === rider.teamId}>
          <div>
            <strong>{index + 1}. {rider.name}</strong>
            <small>{rider.teamName}{rider.teamId.startsWith("bot-") ? " · IA" : ""}</small>
          </div>
          <span>{index ? gap(time - standings[0].time) || "m.t." : done ? "Victoire" : "En tête"}
            {points > 0 && <b> · {points} pts</b>}
          </span>
        </div>;
      })}
    </details>
  </>;
}
