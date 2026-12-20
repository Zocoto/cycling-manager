"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { CxGroup } from "@/lib/game/cyclocross-groups";
import type { CxRider } from "@/lib/game/cyclocross-types";
import { cxTags } from "./cyclocross-scene";
import { cxSignal, CxSignalLabel } from "./cyclocross-signals";
import css from "./cyclocross-gaps.module.css";

type Props = {
  groups: CxGroup[];
  own: CxRider[];
  focusedId?: string;
  onFocusGroup?: (group: CxGroup) => void;
};

export function cxGap(seconds: number) {
  return " +" + (Math.round(seconds * 10) / 10).toFixed(1).replace(".", ",") + " s";
}

// A solo effort cannot pace the bunch, even at the front. Show that rider's
// own effort only while isolated or when everyone is riding independently.
export function cxGroupEffort(group: CxGroup): { effort: number; relay: boolean; source?: "solo" | "group" } {
  const pull = group.members.reduce((best, row) =>
    row.action === "pull" ? Math.max(best, row.appliedEffort ?? row.effort) : best, 0);
  const head = group.members.find(row => row.action !== "solo") ?? group.members[0];
  const effort = head?.appliedEffort ?? head?.effort ?? 0;
  if (pull && (pull >= 50 || pull >= effort)) return { effort: pull, relay: true };
  if (group.members[0]?.action === "solo") return { effort, relay: false, source: head.action === "solo" ? "solo" : "group" };
  return { effort, relay: false };
}

function GroupPace({ group }: { group: CxGroup }) {
  const { effort, relay, source } = cxGroupEffort(group);
  if (!effort) return <span className={css.pace}>—</span>;
  return <span className={css.pace} role="group" aria-label="Rythme" data-relay={relay}
    data-intensity={effort >= 90 ? "high" : effort >= 80 ? "medium" : "low"}>
    <small>{relay ? "Relais" : source === "solo" ? "Solo" : source === "group" ? "Groupe"
      : <><span>Rythme du 1er</span><abbr title="Rythme du 1er">1er</abbr></>}</small>
    <b>{relay && <svg viewBox="0 0 14 10" width="13" height="10" aria-hidden="true">
      <path d="M1 1 5 5 1 9M7 1 11 5 7 9" stroke="currentColor" strokeWidth="2.5" fill="none" />
    </svg>}{effort} %</b>
  </span>;
}

function GroupIdentity({ group, own, focusedId, onFocusGroup }: Omit<Props, "groups"> & { group: CxGroup }) {
  const count = group.members.length;
  const number = group.index + 1;
  const label = "Voir le groupe G" + number;
  return <>
    <div className={css.identity}>
      {group.label !== "Groupe " + number && <span>{group.label}</span>}
      <span className={css.count} role="img" aria-label={count + (count === 1 ? " coureur" : " coureurs")}>
        <svg width="12" height="13" viewBox="0 0 12 13" aria-hidden="true" fill="currentColor">
          <circle cx="6" cy="3" r="2.65" />
          <path d="M1 12v-1a5 4.4 0 0 1 10 0v1Z" />
        </svg>{count}
      </span>
    </div>
    <div className={css.bibs}>
      {own.map((rider, i) => group.members.some(s => s.id === rider.id) &&
        <span key={rider.id} aria-label={rider.name} title={rider.name} data-tracked={rider.id === focusedId}
          style={{ backgroundColor: cxTags[i] }}>{i + 1}</span>)}
      {onFocusGroup && <button className={css.camera} type="button" aria-label={label} title={label}
        onClick={() => onFocusGroup(group)}>
        <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true">
          <rect x="1" y="4" width="12" height="12" rx="2.5" />
          <path d="M14.4 8.1 18 5.2q1-.7 1 .6v8.4q0 1.3-1 .6l-3.6-2.9Z" />
        </svg>
      </button>}
    </div>
  </>;
}

function Trend({ delta }: { delta: number }) {
  const closing = delta < 0;
  const label = closing ? "Se rapproche de la tête" : "Perd du terrain";
  return <span className={css.trend} data-closing={closing}>
    {Math.abs(delta) >= 0.05 && <svg viewBox="0 0 16 16" role="img" aria-label={label}>
      <title>{label}</title>
      <path d="M2 12 7 7 9 9 14 4M8 4h6v6" stroke="currentColor" fill="none"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>}
  </span>;
}

// The list follows the riders' direction on the course. Only pan the strip,
// never the page. A clock refresh must not interrupt a DS browsing other groups.
export function GroupGaps({ groups, own, focusedId, onFocusGroup }: Props) {
  const track = useRef<HTMLOListElement>(null);
  const [edges, setEdges] = useState({ rear: false, front: false });
  const focused = groups.findIndex(g => g.members.some(r => r.id === focusedId));
  const size = groups.length;
  const single = size === 1;
  function checkEdges(el: HTMLOListElement) {
    // When the arrows are shown they take some space themselves.
    const overflow = el.scrollWidth > el.parentElement!.clientWidth + 1;
    const rear = overflow && el.scrollLeft > 1;
    const front = overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges(old => old.rear === rear && old.front === front ? old : { rear, front });
  }
  useLayoutEffect(() => {
    const el = track.current;
    if (!el || size < 2) return;
    function center() {
      if (!el) return;
      const item = el.children[size - 1 - Math.max(0, focused)] as HTMLElement;
      el.scrollLeft = item.offsetLeft + (item.offsetWidth - el.clientWidth) / 2;
    }
    center();
    const observer = new ResizeObserver(() => {
      center();
      checkEdges(el);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [size, focused, focusedId]);

  function page(direction: number) {
    const el = track.current;
    if (el) el.scrollBy({ left: direction * Math.max(el.clientWidth / 2, el.clientWidth - el.children[0].clientWidth) });
  }

  if (!size) return null;
  const signals = { attack: 0, drop: 0 };
  for (const group of groups) for (const rider of group.members) {
    const signal = cxSignal(rider);
    if (signal) signals[signal]++;
  }
  const overflow = !single && (edges.rear || edges.front);
  return <div className={css.board} role="group" aria-label="Groupes en course">
    <div role="status" className={css.signals}>
      {signals.attack > 0 && <CxSignalLabel signal="attack" count={signals.attack} />}
      {signals.drop > 0 && <CxSignalLabel signal="drop" count={signals.drop} />}
    </div>
    <div className={css.strip}>
      {overflow && <button className={css.arrow} type="button" disabled={!edges.rear}
        aria-label="Voir les groupes à l’arrière" onClick={() => page(-1)}>‹</button>}
      <ol ref={track} className={css.track} data-single={single} onScroll={e => checkEdges(e.currentTarget)}>
        {groups.slice().reverse().map(group => {
          const ahead = groups[group.index - 1];
          return <li key={group.index} className={css.group} aria-current={group.index === focused ? "true" : undefined}>
            <b className={css.number}>G{group.index + 1}</b>
            {ahead && <span className={css.interval} role="group" aria-label="Écart avec le groupe précédent"
              title="Écart avec le groupe précédent"><b>{cxGap(group.gap - ahead.gap)}</b></span>}
            <GroupIdentity group={group} own={own} focusedId={focusedId} onFocusGroup={onFocusGroup} />
            {ahead ? <div className={css.time} role="group" aria-label="Écart avec la tête" title="Écart avec la tête">
              <span>Tête</span><b>{cxGap(group.gap)}</b>
              <Trend delta={group.members[0].gapDelta ?? 0} />
            </div> : <span className={css.leader}>En tête</span>}
            <GroupPace group={group} />
          </li>;
        })}
      </ol>
      {overflow && <button className={css.arrow} type="button" disabled={!edges.front}
        aria-label="Voir les groupes de tête" onClick={() => page(1)}>›</button>}
    </div>
  </div>;
}
