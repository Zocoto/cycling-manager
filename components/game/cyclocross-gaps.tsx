"use client";

import { useState } from "react";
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

function interval(seconds: number) {
  return " +" + (Math.round(seconds * 10) / 10).toFixed(1).replace(".", ",") + "″";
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
  if (!effort) return <>—</>;
  return <span className={css.pace} data-relay={relay}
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
  return <div className={css.identity}>
    <b className={css.number}>G{number}</b>
    <span className={css.label}>{group.label !== "Groupe " + number && group.label}</span>
    <span className={css.count} role="img" aria-label={count + (count === 1 ? " coureur" : " coureurs")}>
      <svg width="12" height="13" viewBox="0 0 12 13" aria-hidden="true" fill="currentColor">
        <circle cx="6" cy="3" r="2.65" />
        <path d="M1 12v-1a5 4.4 0 0 1 10 0v1Z" />
      </svg>{count}
    </span>
    <span className={css.bibs}>
      {own.map((rider, i) => group.members.some(s => s.id === rider.id) &&
        <span key={rider.id} aria-label={rider.name} title={rider.name} data-tracked={rider.id === focusedId}
          style={{ backgroundColor: cxTags[i] }}>{i + 1}</span>)}
    </span>
    {onFocusGroup && <button className={css.camera} type="button" aria-label={label} title={label}
      onClick={() => onFocusGroup(group)}>
      <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true">
        <rect x="1" y="4" width="12" height="12" rx="2.5" />
        <path d="M14.4 8.1 18 5.2q1-.7 1 .6v8.4q0 1.3-1 .6l-3.6-2.9Z" />
      </svg>
    </button>}
  </div>;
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

export function GroupGaps({ groups, own, focusedId, onFocusGroup }: Props) {
  const [expanded, setExpanded] = useState(false);
  if (!groups.length) return null;
  const focused = groups.findIndex(g => g.members.some(r => r.id === focusedId));
  const single = groups.length === 1;
  const compact = groups.length > 4 && !expanded;
  // Keep the leader and three consecutive groups around the tracked rider.
  // All intervals still refer to the full field, including hidden groups.
  const start = Math.max(1, Math.min(focused - 1, groups.length - 3));
  const maxGap = groups.at(-1)!.gap || 1;
  const signals = { attack: 0, drop: 0 };
  for (const group of groups) for (const rider of group.members) {
    const signal = cxSignal(rider);
    if (signal) signals[signal]++;
  }
  return <div className={css.board} role="group" aria-label="Groupes en course">
    <div role="status" className={css.signals}>
      {signals.attack > 0 && <CxSignalLabel signal="attack" count={signals.attack} />}
      {signals.drop > 0 && <CxSignalLabel signal="drop" count={signals.drop} />}
    </div>
    <table className={css.table} data-interactive={!!onFocusGroup}>
      <colgroup><col /><col className={css.rhythm} /><col className={css.interval} /><col className={css.total} /></colgroup>
      {!single && <thead><tr>
        <th scope="col">Groupes <span>{groups.length}</span></th>
        <th scope="col">Rythme</th>
        <th scope="col" aria-label="Écart avec le groupe précédent" title="Écart avec le groupe précédent">Devant</th>
        <th scope="col" aria-label="Écart avec la tête" title="Écart avec la tête">Tête</th>
      </tr></thead>}
      <tbody>{groups.map((group, i) => {
        if (compact && i !== 0 && (i < start || i >= start + 3)) return null;
        const previous = groups[i - 1];
        return <tr key={group.index} aria-current={i === focused ? "true" : undefined}
          data-skipped={compact && start > 1 && i === start}>
          <th scope="row" colSpan={single ? 2 : 1}>
            <GroupIdentity group={group} own={own} focusedId={focusedId} onFocusGroup={onFocusGroup} />
          </th>
          <td className={css.paceCell}><GroupPace group={group} /></td>
          {!single && <td>
            {previous ? <div className={css.time}>
              <span className={css.previous}>G{previous.index + 1}</span>
              <b>{interval(group.gap - previous.gap)}</b>
            </div> : <span aria-hidden="true">—</span>}
          </td>}
          <td>
            {i === 0 ? <span className={css.leader}>En tête</span> : <>
              <i className={css.bar} aria-hidden="true" style={{ width: (100 * group.gap / maxGap) + "%" }} />
              <div className={css.time}>
                <b>{interval(group.gap)}</b>
                <Trend delta={group.members[0].gapDelta ?? 0} />
              </div>
            </>}
          </td>
        </tr>;
      })}</tbody>
    </table>
    {groups.length > 4 && <button className={css.toggle} type="button" aria-expanded={expanded}
      onClick={() => setExpanded(open => !open)}>
      {expanded ? "Réduire" : "Tous les groupes"}
      <svg viewBox="0 0 14 8" width="12" height="7" aria-hidden="true">
        <path d="M1 1 7 7 13 1" stroke="currentColor" strokeWidth="2" fill="none" />
      </svg>
    </button>}
  </div>;
}
