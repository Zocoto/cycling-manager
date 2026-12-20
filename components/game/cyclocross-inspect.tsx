"use client";

import { useCallback, useEffect, useId, useRef, useState, type MouseEvent, type RefObject } from "react";
import type { CxCourse, CxRider, CxStanding } from "@/lib/game/cyclocross-types";
import { cxAbility, cxCoursePassages, cxTerrain, cxTerrainWeights } from "@/lib/game/cyclocross-terrain";
import { actions } from "./cyclocross-model";
import { cxSignal, CxSignalLabel, cxSignalTitle } from "./cyclocross-signals";
import signalCSS from "./cyclocross-signals.module.css";
import css from "./cyclocross-pilot.module.css";
import tip from "./cyclocross-inspect.module.css";

type Spot = { id: string; x: number; y: number; scale: number };
type Tag = { id: string; x: number; y: number; width: number };
export type CxInspection = { spots: Spot[]; tags?: Tag[]; active?: string; refresh?: () => void };

// Use the projected centre of the rider and bike together. On touch, repeated
// taps let a DS inspect overlapping riders without affecting the active order.
export function cxInspectAt(spots: Spot[], x: number, y: number, current?: string, tags?: Tag[]) {
  // The nameplate points to a single rider even inside a dense bunch.
  const tag = tags?.find(t => Math.abs(x - t.x) <= t.width / 2 + 2 && Math.abs(y - t.y) <= 13);
  if (tag) return tag.id === current ? undefined : tag.id;
  const candidates = spots.map(spot => {
    const radius = Math.max(21, 24 * spot.scale);
    const d = Math.hypot(x - spot.x, y - spot.y);
    return { id: spot.id, d, radius };
  }).filter(item => item.d <= item.radius).sort((a, b) => a.d - b.d);
  const close = candidates.filter(item => item.d <= candidates[0].d + 13);
  return close[close.findIndex(item => item.id === current) + 1]?.id;
}

export function cxOrderLabel(row: CxStanding, tick: number) {
  if (!tick) return "Au départ";
  if (row.action === "place") return "Se placer";
  if (row.action === "launch") return "Lancer le sprint";
  return actions[row.action].label;
}

const decimal = (n: number) => n.toFixed(1).replace(".", ",");

export function CxRaceSkills({ rider, course, tick }: { rider: CxRider; course: CxCourse; tick: number }) {
  const panel = useId();
  const [picked, setPicked] = useState<string>();
  const [peek, setPeek] = useState<string>();
  const current = cxTerrain(course, tick);
  const passages = cxCoursePassages(course);
  const selected = passages.find(p => p.label === (peek ?? picked));
  return <div className={tip.skills} role="group" aria-label="Tous les terrains">
    {passages.map(part => {
      const open = selected?.label === part.label;
      return <button key={part.label} className={tip.score} type="button"
        aria-current={current.label === part.label ? "true" : undefined}
        aria-expanded={open} aria-controls={open ? panel : undefined}
        onPointerEnter={e => { if (e.pointerType === "mouse") setPeek(part.label); }}
        onPointerLeave={() => setPeek(undefined)}
        onClick={() => {
          setPeek(undefined);
          setPicked(picked === part.label ? undefined : part.label);
        }}>
        <span>{part.label}</span>
        <b>{decimal(cxAbility(rider, course, part).score)}</b>
      </button>;
    })}
    {selected && <div className={tip.weights} id={panel} role="group" aria-label="Poids des notes">
      {cxTerrainWeights(rider, course, selected).map(({ key, label, value, weight }) =>
        <span key={key}><b>{label} {Math.round(value)}</b> × {decimal(weight * 100)} %</span>)}
    </div>}
  </div>;
}

export function CxInspector({ inspection, standings, riders, tick, highlight, course }: {
  inspection: RefObject<CxInspection>; standings: CxStanding[]; riders: CxRider[]; tick: number;
  course: CxCourse;
  highlight: (id?: string) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const pending = useRef<number | undefined>(undefined);
  const [hover, setHover] = useState<string>();
  const [pin, setPin] = useState<string>();
  const id = pin ?? hover;
  const listId = useId();
  const index = standings.findIndex(s => s.id === id);
  const row = standings[index];
  const signal = row && cxSignal(row);
  const rider = riders.find(r => r.id === id);
  const clear = useCallback(() => {
    window.clearTimeout(pending.current);
    setHover(undefined);
    setPin(undefined);
  }, []);
  useEffect(() => {
    highlight(id);
  }, [highlight, id]);
  useEffect(() => {
    if (!id) return;
    function outside(e: PointerEvent) {
      if (!element.current?.contains(e.target as Node)) clear();
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [id, clear]);
  useEffect(() => () => window.clearTimeout(pending.current), []);

  function at(e: MouseEvent<HTMLDivElement>, current?: string) {
    const box = e.currentTarget.getBoundingClientRect();
    return cxInspectAt(inspection.current.spots, e.clientX - box.left, e.clientY - box.top, current, inspection.current.tags);
  }
  function cancelSwitch() {
    window.clearTimeout(pending.current);
  }
  function close() {
    clear();
    target.current?.focus({ preventScroll: true });
  }
  return <div ref={element} className={css.inspect}
    onPointerLeave={() => { cancelSwitch(); setHover(undefined); }}
    onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) clear(); }}
    onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <div ref={target} className={tip.target} role="listbox" tabIndex={0}
      aria-label="Observer les coureurs" aria-activedescendant={row ? listId + index : undefined}
      onPointerMove={e => {
        if (pin || e.pointerType !== "mouse") return;
        cancelSwitch();
        const next = at(e);
        // Crossing another rider on the way to the panel should not swap
        // the rider being inspected. Settle only after the pointer stops.
        if (!hover || hover === next) setHover(next);
        else pending.current = window.setTimeout(() => setHover(next), 240);
      }}
      onClick={e => { cancelSwitch(); setHover(undefined); setPin(at(e, pin)); }}
      onKeyDown={e => {
        const step = ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 :
          ["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 0;
        if (!step || !standings.length) return;
        e.preventDefault();
        cancelSwitch();
        const start = index < 0 && step < 0 ? 0 : index;
        setPin(standings[(start + step + standings.length) % standings.length].id);
      }}>
      {standings.map((pos, i) => {
        const notice = cxSignal(pos);
        return <span className={css.inspectOption} key={pos.id} id={listId + i}
          role="option" aria-selected={pos.id === id}>
          {riders.find(r => r.id === pos.id)?.name} · {cxOrderLabel(pos, tick)} {tick > 0 && (pos.appliedEffort ?? pos.effort) + " %"}
          {notice && " · " + cxSignalTitle[notice]}
        </span>;
      })}
    </div>
    {rider && row && <div className={css.riderTip + " " + tip.panel} role="group" aria-label={rider.name}
      onPointerEnter={cancelSwitch} onPointerDown={() => setPin(rider.id)} onFocus={() => setPin(rider.id)}>
      <span><b>{rider.name}</b><small>{rider.teamName}</small></span>
      <div className={signalCSS.detail}>
        <strong data-relay={row.action === "pull"}>
          {cxOrderLabel(row, tick)}{tick > 0 && <em aria-label="Effort appliqué">{row.appliedEffort ?? row.effort} %</em>}
        </strong>
        {signal && <CxSignalLabel signal={signal} />}
      </div>
      <button className={tip.close} type="button" aria-label="Fermer" onClick={close}>×</button>
      <CxRaceSkills key={rider.id} rider={rider} course={course} tick={tick} />
    </div>}
  </div>;
}
