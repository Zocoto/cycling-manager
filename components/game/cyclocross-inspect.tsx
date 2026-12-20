"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type RefObject } from "react";
import type { CxCourse, CxRider, CxStanding } from "@/lib/game/cyclocross-types";
import { cxTerrain } from "@/lib/game/cyclocross-terrain";
import { actions } from "./cyclocross-model";
import { cxSignal, CxSignalLabel, cxSignalTitle } from "./cyclocross-signals";
import signalCSS from "./cyclocross-signals.module.css";
import css from "./cyclocross-pilot.module.css";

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

const skills = [
  ["ter", "TER"], ["rel", "REL"], ["acceleration", "ACC"], ["sprint", "SPR"], ["flat", "PLA"],
  ["hills", "VAL"], ["mountain", "MON"], ["downhill", "DES"], ["endurance", "END"], ["resistance", "RES"],
] as const;

export function CxRaceSkills({ rider, course, tick }: { rider: CxRider; course: CxCourse; tick: number }) {
  const { stats } = cxTerrain(course, tick);
  return <div className={css.raceSkills}>
    {skills.map(([key, label]) => <span key={key} data-terrain={stats.some(k => k === key)}>
      {label} <b>{Math.round(rider[key] ?? rider.ter)}</b>
    </span>)}
  </div>;
}

export function CxInspector({ inspection, standings, riders, tick, highlight, course }: {
  inspection: RefObject<CxInspection>; standings: CxStanding[]; riders: CxRider[]; tick: number;
  course: CxCourse;
  highlight: (id?: string) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<string>();
  const [pin, setPin] = useState<string>();
  const id = pin ?? hover;
  const listId = useId();
  const index = standings.findIndex(s => s.id === id);
  const row = standings[index];
  const signal = row && cxSignal(row);
  const rider = riders.find(r => r.id === id);
  useEffect(() => {
    highlight(id);
  }, [highlight, id]);
  useEffect(() => {
    if (!pin) return;
    function outside(e: PointerEvent) {
      if (!element.current?.contains(e.target as Node)) setPin(undefined);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [pin]);

  function at(e: MouseEvent<HTMLDivElement>, current?: string) {
    const box = e.currentTarget.getBoundingClientRect();
    return cxInspectAt(inspection.current.spots, e.clientX - box.left, e.clientY - box.top, current, inspection.current.tags);
  }
  function clear() { setHover(undefined); setPin(undefined); }
  return <div ref={element} className={css.inspect} role="listbox" tabIndex={0}
    aria-label="Observer les coureurs" aria-activedescendant={row ? listId + index : undefined}
    onPointerMove={e => { if (!pin && e.pointerType === "mouse") setHover(at(e)); }}
    onPointerLeave={() => setHover(undefined)}
    onClick={e => { setHover(undefined); setPin(at(e, pin)); }}
    onBlur={clear}
    onKeyDown={e => {
      if (e.key === "Escape") { clear(); return; }
      const step = ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 :
        ["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 0;
      if (!step || !standings.length) return;
      e.preventDefault();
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
    {rider && row && <div className={css.riderTip} role="tooltip">
      <span><b>{rider.name}</b><small>{rider.teamName}</small></span>
      <div className={signalCSS.detail}>
        <strong data-relay={row.action === "pull"}>
          {cxOrderLabel(row, tick)}{tick > 0 && <em aria-label="Effort appliqué">{row.appliedEffort ?? row.effort} %</em>}
        </strong>
        {signal && <CxSignalLabel signal={signal} />}
      </div>
      <CxRaceSkills rider={rider} course={course} tick={tick} />
    </div>}
  </div>;
}
