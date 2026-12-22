"use client";

import { useCallback, useEffect, useId, useRef, useState, type MouseEvent, type RefObject } from "react";
import { CX_TICKS, type CxCourse, type CxRider, type CxStanding } from "@/lib/game/cyclocross-types";
import { cxSectorIndex, cxSectorProfiles, cxSectorWeights } from "@/lib/game/cyclocross-terrain";
import { CxSectorDetails, CxTerrainRating } from "./cyclocross-rating";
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
  const current = cxSectorIndex(tick);
  const sectors = cxSectorProfiles(course);
  const selected = sectors.find(p => p.label === (peek ?? picked));
  return <div className={tip.skills} role="group" aria-label="Tous les terrains">
    {sectors.map((part, index) => {
      const open = selected?.label === part.label;
      return <button key={part.label} className={tip.score} type="button"
        aria-current={current === index ? "true" : undefined}
        aria-expanded={open} aria-controls={open ? panel : undefined}
        onPointerEnter={e => { if (e.pointerType === "mouse") setPeek(part.label); }}
        onPointerLeave={() => setPeek(undefined)}
        onClick={() => {
          setPeek(undefined);
          setPicked(picked === part.label ? undefined : part.label);
        }}>
        <span>{part.label}</span>
        <CxTerrainRating rider={rider} course={course} part={part} />
      </button>;
    })}
    {selected && <div className={tip.weights} id={panel} role="group" aria-label="Poids des notes">
      <CxSectorDetails rider={rider} course={course} part={selected} compact />
      {cxSectorWeights(rider, course, selected).map(({ key, label, value, weight }) =>
        <span key={key}><b>{label} {Math.round(value)}</b> × {decimal(weight * 100)} %</span>)}
    </div>}
  </div>;
}

type Point = { x: number; y: number };
type InspectionHit = { id: string; tagBottom?: number };

// Only give the mouse a grace period when it is on its way up to the
// rating buttons. Lateral passes through a bunch must never be debounced.
export function cxHeadsToPanel(from: Point, to: Point, panel: Pick<DOMRect, "bottom" | "left" | "right">) {
  const rise = from.y - to.y;
  if (rise <= 0 || to.y < panel.bottom) return false;
  const crossing = to.x + (to.x - from.x) * (to.y - panel.bottom) / rise;
  return crossing >= panel.left && crossing <= panel.right;
}

export function CxInspector({ inspection, standings, riders, tick, highlight, course, teamId, onSelectRider }: {
  inspection: RefObject<CxInspection>; standings: CxStanding[]; riders: CxRider[]; tick: number;
  course: CxCourse;
  teamId?: string;
  onSelectRider?: (id: string) => void;
  highlight: (id?: string) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef<Point | undefined>(undefined);
  const mouseDown = useRef(false);
  const pending = useRef<number | undefined>(undefined);
  const [hit, setHit] = useState<InspectionHit>();
  const id = hit?.id;
  const listId = useId();
  const index = standings.findIndex(s => s.id === id);
  const row = standings[index];
  const signal = row && cxSignal(row);
  const rider = riders.find(r => r.id === id);
  const clear = useCallback(() => {
    window.clearTimeout(pending.current);
    previous.current = undefined;
    setHit(undefined);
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

  function at(e: MouseEvent<HTMLDivElement>, current?: string): InspectionHit | undefined {
    const box = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - box.top;
    const { spots, tags } = inspection.current;
    const next = cxInspectAt(spots, e.clientX - box.left, y, current, tags);
    if (!next) return;
    // On small tracks the ratings would open directly over a hovered tag,
    // swallowing the click or the next tap on a neighbouring teammate.
    const tag = tags?.find(t => t.id === next && Math.abs(y - t.y) <= 13);
    return { id: next, tagBottom: tag ? Math.ceil(tag.y + 15) : undefined };
  }
  function cancelSwitch() {
    window.clearTimeout(pending.current);
  }
  // Observation is independent from the DS's controls. Only an explicit
  // activation of one of their starters can change the selected rider.
  function selectable(candidate?: string): candidate is string {
    return !!candidate && !!teamId && !!onSelectRider && tick < CX_TICKS &&
      riders.some(r => r.id === candidate && r.teamId === teamId) &&
      standings.some(s => s.id === candidate);
  }
  function close() {
    clear();
    target.current?.focus({ preventScroll: true });
  }
  return <div ref={element} className={css.inspect}
    onPointerLeave={e => { if (e.pointerType === "mouse") clear(); }}
    onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) clear(); }}
    onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <div ref={target} className={tip.target} role="listbox" tabIndex={0}
      aria-label="Observer les coureurs" aria-activedescendant={row ? listId + index : undefined}
      aria-keyshortcuts={selectable(id) ? "Enter" : undefined}
      onPointerMove={e => {
        if (e.pointerType !== "mouse") return;
        cancelSwitch();
        const from = previous.current;
        const to = { x: e.clientX, y: e.clientY };
        previous.current = to;
        const next = at(e);
        if (next?.id === id && next?.tagBottom === hit?.tagBottom) return;
        if (id && (!next || (from && from.y > to.y && panel.current &&
            cxHeadsToPanel(from, to, panel.current.getBoundingClientRect())))) {
          pending.current = window.setTimeout(() => setHit(next), 160);
        } else {
          setHit(next);
        }
      }}
      onPointerDown={e => { mouseDown.current = e.pointerType === "mouse"; }}
      onClick={e => {
        cancelSwitch();
        // A click never locks out further mouse moves. Successive taps still
        // cycle through overlapping bikes and dismiss the last rider.
        const next = at(e, mouseDown.current ? undefined : id);
        setHit(next);
        if (selectable(next?.id)) onSelectRider?.(next.id);
      }}
      onKeyDown={e => {
        if (e.key === "Enter" && selectable(id)) {
          e.preventDefault();
          cancelSwitch();
          if (!e.repeat) onSelectRider?.(id);
          return;
        }
        const step = ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 :
          ["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 0;
        if (!step || !standings.length) return;
        e.preventDefault();
        cancelSwitch();
        const start = index < 0 && step < 0 ? 0 : index;
        setHit({ id: standings[(start + step + standings.length) % standings.length].id });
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
    {rider && row && <div ref={panel} className={css.riderTip + " " + tip.panel} role="group" aria-label={rider.name}
      style={hit?.tagBottom ? { top: hit.tagBottom, maxHeight: `calc(100% - ${hit.tagBottom + 3}px)` } : undefined}
      onPointerEnter={cancelSwitch} onPointerDown={cancelSwitch} onFocus={cancelSwitch}>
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
